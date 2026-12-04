using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using LavaJato.Api;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace LavaJato.Api.Tests;

public sealed class DeploymentIntegrationTests
{
    private static string Certificate()
    {
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest("CN=LavaJato test key encryption", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddDays(2));
        return Convert.ToBase64String(certificate.Export(X509ContentType.Pfx));
    }

    [Fact]
    public async Task Encrypted_Postgres_keyring_preserves_remembered_cookie_after_restart_without_disk_keys()
    {
        await using var fixture = await ApiFixture.Create("Production", new()
        {
            ["DataProtection:Provider"] = "Postgres",
            ["DataProtection:CertificateBase64"] = Certificate()
        });
        using var before = fixture.Browser();
        Assert.Equal(HttpStatusCode.OK, (await before.Login(fixture.AdminEmail, fixture.InitialPassword, true)).StatusCode);
        var cookies = before.Cookies.GetCookies(new Uri("https://localhost"));
        await fixture.Restart();
        using var after = fixture.Browser();
        foreach (Cookie cookie in cookies) after.Cookies.Add(new Uri("https://localhost"), cookie);
        Assert.Equal(HttpStatusCode.OK, (await after.Send("/api/auth/me")).StatusCode);
        Assert.False(Directory.Exists(fixture.KeysPath));
        await using var scope = fixture.App.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
        var keys = await db.Database.SqlQueryRaw<string>("SELECT \"Xml\" AS \"Value\" FROM \"DataProtectionKeys\"").ToListAsync(TestContext.Current.CancellationToken);
        Assert.NotEmpty(keys);
        Assert.All(keys, xml =>
        {
            Assert.Contains("encryptedSecret", xml);
            Assert.DoesNotContain("<masterKey", xml);
        });
        var tables = await db.Database.SqlQueryRaw<string>("SELECT tablename AS \"Value\" FROM pg_tables WHERE schemaname = current_schema()").ToListAsync(TestContext.Current.CancellationToken);
        Assert.Contains("AspNetUsers", tables);
        Assert.Contains("DataProtectionKeys", tables);
        Assert.Contains("__EFMigrationsHistory", tables);
    }

    [Theory]
    [InlineData("DataProtection:Provider", "Postgres", "CertificateBase64")]
    [InlineData("DataProtection:Provider", "Typo", "Provider")]
    [InlineData("ForwardedHeaders:Enabled", "true", "KnownProxies")]
    [InlineData("ASPNETCORE_FORWARDEDHEADERS_ENABLED", "true", "não é permitido")]
    public async Task Invalid_deployment_configuration_fails_before_listening(string key, string value, string expected)
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment("Production");
            builder.UseSetting(key, value);
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?> { [key] = value }));
        });
        var failure = Assert.Throws<InvalidOperationException>(() => factory.CreateClient());
        Assert.Contains(expected, failure.Message);
    }

    [Fact]
    public async Task Opt_in_startup_migrates_and_bootstraps_once_without_resetting_existing_admin()
    {
        await using var fixture = await ApiFixture.Create("Development", new() { ["Deployment:InitializeDatabase"] = "true" });
        using var admin = await fixture.Admin();
        await fixture.Restart();
        using var after = fixture.Browser();
        Assert.Equal(HttpStatusCode.OK, (await after.Login(fixture.AdminEmail, fixture.AdminPassword)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await after.Login(fixture.AdminEmail, fixture.InitialPassword)).StatusCode);
        await using var scope = fixture.App.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
        await Maintenance.BootstrapIfEmptyAsync(scope.ServiceProvider, null, null, null);
        Assert.Equal(1, await db.Users.CountAsync(TestContext.Current.CancellationToken));
        Assert.Equal(1, await db.AuditEvents.CountAsync(x => x.Action == "bootstrap.created", TestContext.Current.CancellationToken));
        Assert.False((await db.Users.SingleAsync(TestContext.Current.CancellationToken)).BootstrapDeviceAvailable);
    }

    [Fact]
    public async Task Production_security_policy_supports_same_origin_app_and_never_falls_back_for_unknown_api()
    {
        await using var fixture = await ApiFixture.Create("Production");
        using var browser = fixture.Browser();
        var response = await browser.Send("/api/does-not-exist");
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var policy = response.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains("script-src 'self'", policy);
        Assert.Contains("connect-src 'self'", policy);
        Assert.DoesNotContain("unsafe-eval", policy);
        Assert.DoesNotContain("script-src 'self' 'unsafe-inline'", policy);
    }

    [Theory]
    [InlineData("10.23.45.67", "ForwardedHeaders:KnownProxies:0", "10.23.45.67", true)]
    [InlineData("10.23.45.67", "ForwardedHeaders:KnownNetworks:0", "10.23.45.0/24", true)]
    [InlineData("10.23.46.67", "ForwardedHeaders:KnownNetworks:0", "10.23.45.0/24", false)]
    public async Task Only_explicitly_trusted_proxy_can_supply_https_and_secure_csrf_cookie(string peer, string trustedKey, string trustedValue, bool accepted)
    {
        await using var fixture = await ApiFixture.Create("Production", new()
        {
            ["ForwardedHeaders:Enabled"] = "true",
            [trustedKey] = trustedValue,
            ["Test:RemoteIp"] = peer
        });
        using var client = fixture.App.CreateClient(new() { BaseAddress = new Uri("http://localhost"), HandleCookies = false });
        client.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.42");
        var response = await client.GetAsync("/api/auth/csrf", TestContext.Current.CancellationToken);
        Assert.Equal(accepted ? HttpStatusCode.OK : HttpStatusCode.BadRequest, response.StatusCode);
        if (accepted) Assert.All(response.Headers.GetValues("Set-Cookie"), cookie => Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase));
        else Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    [Fact]
    public async Task Static_frontend_and_deep_link_are_served_with_csp_but_api_and_missing_assets_stay_404()
    {
        var webRoot = Path.Combine(Path.GetTempPath(), "lava-wwwroot-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(webRoot);
        await File.WriteAllTextAsync(Path.Combine(webRoot, "index.html"), "<!doctype html><title>Frontend fixture</title>", TestContext.Current.CancellationToken);
        await File.WriteAllTextAsync(Path.Combine(webRoot, "app.js"), "document.title = 'Frontend fixture';", TestContext.Current.CancellationToken);
        try
        {
            await using var fixture = await ApiFixture.Create("Production", new() { ["Test:WebRoot"] = webRoot });
            using var browser = fixture.Browser();
            foreach (var path in new[] { "/", "/administracao/funcionarios" })
            {
                var response = await browser.Send(path);
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
                Assert.Contains("Frontend fixture", await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
                Assert.Contains("script-src 'self'", response.Headers.GetValues("Content-Security-Policy").Single());
            }
            Assert.Equal(HttpStatusCode.OK, (await browser.Send("/app.js")).StatusCode);
            foreach (var path in new[] { "/api/unknown", "/api/unknown.js", "/missing.js" })
                Assert.Equal(HttpStatusCode.NotFound, (await browser.Send(path)).StatusCode);
        }
        finally { Directory.Delete(webRoot, recursive: true); }
    }
}
