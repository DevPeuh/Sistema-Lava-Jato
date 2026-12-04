using System.Net;
using System.Security.Cryptography;
using System.Text;
using LavaJato.Api;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace LavaJato.Api.Tests;

public sealed class AuthIntegrationTests
{
    [Fact]
    public async Task Concurrent_first_enrollments_approve_exactly_one_bootstrap_browser()
    {
        await using var fixture = await ApiFixture.Create();
        var browsers = Enumerable.Range(0, 6).Select(_ => fixture.Browser()).ToArray();
        try
        {
            var responses = await Task.WhenAll(browsers.Select(browser => browser.Login(fixture.AdminEmail, fixture.InitialPassword)));
            Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
            var sessions = await Task.WhenAll(responses.Select(Browser.Json));
            Assert.Single(sessions, session => session.GetProperty("device").GetProperty("status").GetString() == "approved");
            Assert.Equal(5, sessions.Count(session => session.GetProperty("device").GetProperty("status").GetString() == "pending"));
        }
        finally { foreach (var browser in browsers) browser.Dispose(); }
    }

    [Fact]
    public async Task Logging_in_again_rotates_device_credential_and_rejects_previous_cookie_pair()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        var before = await Browser.Json(await browser.Login(fixture.AdminEmail, fixture.InitialPassword));
        using var captured = fixture.Browser();
        foreach (Cookie cookie in browser.Cookies.GetCookies(new Uri("https://localhost"))) captured.Cookies.Add(new Uri("https://localhost"), cookie);
        var after = await Browser.Json(await browser.Login(fixture.AdminEmail, fixture.InitialPassword));
        Assert.Equal(before.GetProperty("device").GetProperty("id").GetString(), after.GetProperty("device").GetProperty("id").GetString());
        Assert.Equal("approved", after.GetProperty("device").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await captured.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await browser.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Production_requires_https_and_all_authentication_cookies_are_secure()
    {
        await using var fixture = await ApiFixture.Create("Production");
        using var plain = fixture.Browser(false);
        Assert.Equal(HttpStatusCode.OK, (await plain.Send("/api/health")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await plain.Send("/api/auth/csrf")).StatusCode);
        using var secure = fixture.Browser();
        var csrf = await secure.Send("/api/auth/csrf");
        Assert.All(csrf.Headers.GetValues("Set-Cookie"), cookie => Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase));
        var login = await secure.Login(fixture.AdminEmail, fixture.InitialPassword);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.All(login.Headers.GetValues("Set-Cookie"), cookie => Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public async Task Development_localhost_http_works_with_http_only_strict_cookies()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser(false);
        var login = await browser.Login(fixture.AdminEmail, fixture.InitialPassword);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var cookie = login.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("lava.auth="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.OK, (await browser.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Session_without_remember_expires_at_twelve_hours_and_device_cookie_is_required()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        await browser.Login(fixture.AdminEmail, fixture.InitialPassword);
        using var stolenAuthOnly = fixture.Browser();
        stolenAuthOnly.Cookies.Add(new Uri("https://localhost"), browser.Cookies.GetCookies(new Uri("https://localhost"))["lava.auth"]!);
        Assert.Equal(HttpStatusCode.Unauthorized, (await stolenAuthOnly.Send("/api/auth/me")).StatusCode);
        fixture.Clock.Advance(TimeSpan.FromHours(11));
        Assert.Equal(HttpStatusCode.OK, (await browser.Send("/api/auth/me")).StatusCode);
        fixture.Clock.Advance(TimeSpan.FromHours(2));
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Pending_admin_cannot_administer_until_approved_and_csrf_covers_every_admin_mutation()
    {
        await using var fixture = await ApiFixture.Create();
        using var admin = await fixture.Admin();
        using var pending = fixture.Browser();
        var login = await Browser.Json(await pending.Login(fixture.AdminEmail, fixture.AdminPassword));
        var deviceId = login.GetProperty("device").GetProperty("id").GetString();
        Assert.Equal(HttpStatusCode.Forbidden, (await pending.Send("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/devices/" + deviceId + "/approve", new { adminPassword = fixture.AdminPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await pending.Send("/api/admin/users")).StatusCode);
        foreach (var (path, method) in new[]
        {
            ("/api/auth/logout", HttpMethod.Post), ("/api/auth/change-password", HttpMethod.Post),
            ("/api/admin/users", HttpMethod.Post), ("/api/admin/users/unknown", HttpMethod.Put),
            ("/api/admin/users/unknown/reset-password", HttpMethod.Post),
            ("/api/admin/devices/" + deviceId + "/approve", HttpMethod.Post),
            ("/api/admin/devices/" + deviceId + "/revoke", HttpMethod.Post)
        }) Assert.Equal(HttpStatusCode.BadRequest, (await admin.Send(path, method, new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/devices/" + deviceId + "/revoke", new { adminPassword = fixture.AdminPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await pending.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.Mutate("/api/admin/devices/" + deviceId + "/approve", new { adminPassword = fixture.AdminPassword })).StatusCode);
    }

    [Fact]
    public async Task Password_change_revokes_old_cookie_reissues_current_and_preserves_session_opt_out()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        var initial = await Browser.Json(await browser.Login(fixture.AdminEmail, fixture.InitialPassword));
        using var captured = fixture.Browser();
        foreach (Cookie cookie in browser.Cookies.GetCookies(new Uri("https://localhost"))) captured.Cookies.Add(new Uri("https://localhost"), cookie);
        var changedResponse = await browser.Mutate("/api/auth/change-password", new { currentPassword = fixture.InitialPassword, newPassword = fixture.AdminPassword });
        var changed = await Browser.Json(changedResponse);
        Assert.False(changed.GetProperty("rememberMe").GetBoolean());
        Assert.Equal(initial.GetProperty("expiresAt").GetString(), changed.GetProperty("expiresAt").GetString());
        Assert.DoesNotContain("expires=", changedResponse.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("lava.auth=")), StringComparison.OrdinalIgnoreCase);
        Assert.Equal(HttpStatusCode.Unauthorized, (await captured.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await browser.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Login_rate_limit_is_independent_of_username_and_returns_safe_429()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        for (var attempt = 0; attempt < 20; attempt++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await browser.Login(Guid.NewGuid().ToString("N") + "@example.test", "incorrect")).StatusCode);
        var rejected = await browser.Login(fixture.AdminEmail, fixture.InitialPassword);
        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.Single((await Browser.Json(rejected)).EnumerateObject());
    }

    [Fact]
    public async Task Csrf_is_required_for_login_and_all_mutations_and_errors_are_safe()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        var body = new { email = fixture.AdminEmail, password = fixture.InitialPassword };
        Assert.Equal(HttpStatusCode.BadRequest, (await browser.Send("/api/auth/login", HttpMethod.Post, body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await browser.Send("/api/auth/login", HttpMethod.Post, body, "forged")).StatusCode);
        var response = await browser.Login(fixture.AdminEmail, "incorrect-password");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var error = await Browser.Json(response);
        Assert.Single(error.EnumerateObject());
        Assert.True(error.TryGetProperty("message", out _));
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [Fact]
    public async Task Bootstrap_is_unique_only_first_browser_is_approved_and_initial_password_is_restricted()
    {
        await using var fixture = await ApiFixture.Create();
        await using var scope = fixture.App.Services.CreateAsyncScope();
        await Assert.ThrowsAsync<InvalidOperationException>(() => Maintenance.BootstrapAsync(scope.ServiceProvider,
            "second@example.test", "Outro", fixture.InitialPassword));
        using var first = fixture.Browser();
        var initial = await Browser.Json(await first.Login(fixture.AdminEmail, fixture.InitialPassword));
        Assert.Equal("approved", initial.GetProperty("device").GetProperty("status").GetString());
        Assert.True(initial.GetProperty("user").GetProperty("mustChangePassword").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await first.Send("/api/admin/users")).StatusCode);
        using var second = fixture.Browser();
        var pending = await Browser.Json(await second.Login(fixture.AdminEmail, fixture.InitialPassword));
        Assert.Equal("pending", pending.GetProperty("device").GetProperty("status").GetString());
        var changed = await first.Mutate("/api/auth/change-password", new { currentPassword = fixture.InitialPassword, newPassword = fixture.AdminPassword });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await second.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await first.Send("/api/admin/users")).StatusCode);
        var stored = await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Users.AsNoTracking().SingleAsync(TestContext.Current.CancellationToken);
        Assert.NotEqual(fixture.AdminPassword, stored.PasswordHash);
        Assert.DoesNotContain(fixture.InitialPassword, stored.PasswordHash!);
    }

    [Theory]
    [InlineData(true, 720)]
    [InlineData(false, 12)]
    public async Task Cookies_use_absolute_expiration_and_logout_invalidates_captured_cookie(bool remember, int hours)
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        var response = await browser.Login(fixture.AdminEmail, fixture.InitialPassword, remember);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var setCookie = response.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("lava.auth="));
        Assert.Contains("httponly", setCookie.ToLowerInvariant());
        Assert.Contains("secure", setCookie.ToLowerInvariant());
        Assert.Contains("samesite=strict", setCookie.ToLowerInvariant());
        Assert.Equal(remember, setCookie.Contains("expires=", StringComparison.OrdinalIgnoreCase));
        var session = await Browser.Json(response);
        var expiration = session.GetProperty("expiresAt").GetDateTimeOffset();
        Assert.InRange((expiration - fixture.Clock.GetUtcNow()).TotalHours, hours - .01, hours + .01);
        using var captured = fixture.Browser();
        captured.Cookies.SetCookies(new Uri("https://localhost"), browser.Cookies.GetCookieHeader(new Uri("https://localhost")).Replace("; ", ", "));
        Assert.Equal(HttpStatusCode.NoContent, (await browser.Mutate("/api/auth/logout", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await captured.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Remembered_cookie_survives_host_restart_but_expires_without_sliding()
    {
        await using var fixture = await ApiFixture.Create();
        using var before = fixture.Browser();
        await before.Login(fixture.AdminEmail, fixture.InitialPassword, true);
        var jar = before.Cookies.GetCookies(new Uri("https://localhost"));
        await fixture.Restart();
        using var after = fixture.Browser();
        foreach (Cookie cookie in jar) after.Cookies.Add(new Uri("https://localhost"), cookie);
        Assert.Equal(HttpStatusCode.OK, (await after.Send("/api/auth/me")).StatusCode);
        fixture.Clock.Advance(TimeSpan.FromDays(29));
        Assert.Equal(HttpStatusCode.OK, (await after.Send("/api/auth/me")).StatusCode);
        fixture.Clock.Advance(TimeSpan.FromDays(2));
        Assert.Equal(HttpStatusCode.Unauthorized, (await after.Send("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Lockout_persists_and_valid_password_does_not_bypass_it()
    {
        await using var fixture = await ApiFixture.Create();
        using var browser = fixture.Browser();
        for (var attempt = 0; attempt < 5; attempt++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await browser.Login(fixture.AdminEmail, "wrong-password")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await browser.Login(fixture.AdminEmail, fixture.InitialPassword)).StatusCode);
    }

    [Theory]
    [InlineData("caixa")]
    [InlineData("lavador")]
    public async Task Employee_needs_password_change_and_device_approval_and_never_gains_admin(string role)
    {
        await using var fixture = await ApiFixture.Create();
        using var admin = await fixture.Admin();
        var email = Guid.NewGuid().ToString("N") + "@example.test";
        var temporary = "Temporary!" + Guid.NewGuid().ToString("N");
        var password = "Permanent!" + Guid.NewGuid().ToString("N");
        var create = await admin.Mutate("/api/admin/users", new { name = "Funcionário", email, role, temporaryPassword = temporary, adminPassword = fixture.AdminPassword });
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        using var employee = fixture.Browser();
        var login = await Browser.Json(await employee.Login(email, temporary, true));
        Assert.Equal(role, login.GetProperty("user").GetProperty("role").GetString());
        Assert.Equal("pending", login.GetProperty("device").GetProperty("status").GetString());
        var deviceId = login.GetProperty("device").GetProperty("id").GetString();
        var expires = login.GetProperty("expiresAt").GetString();
        var change = await Browser.Json(await employee.Mutate("/api/auth/change-password", new { currentPassword = temporary, newPassword = password }));
        Assert.Equal(expires, change.GetProperty("expiresAt").GetString());
        Assert.True(change.GetProperty("rememberMe").GetBoolean());
        Assert.Equal("pending", change.GetProperty("device").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Send("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Mutate("/api/admin/devices/" + deviceId + "/approve", new { adminPassword = password })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/devices/" + deviceId + "/approve", new { adminPassword = fixture.AdminPassword })).StatusCode);
        Assert.Equal("approved", (await Browser.Json(await employee.Send("/api/auth/me"))).GetProperty("device").GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Send("/api/admin/devices")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/devices/" + deviceId + "/revoke", new { adminPassword = fixture.AdminPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Login(email, password)).StatusCode);
        using var newBrowser = fixture.Browser();
        Assert.Equal("pending", (await Browser.Json(await newBrowser.Login(email, password))).GetProperty("device").GetProperty("status").GetString());
        await using var scope = fixture.App.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
        var devices = await db.Devices.AsNoTracking().ToListAsync(TestContext.Current.CancellationToken);
        var rawCookie = newBrowser.Cookies.GetCookies(new Uri("https://localhost"))["lava.device"]!.Value;
        Assert.DoesNotContain(devices, d => d.CredentialHash == rawCookie);
        Assert.Contains(devices, d => d.CredentialHash == Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawCookie))));
        Assert.True(await db.AuditEvents.AnyAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Admin_confirmation_self_protection_and_role_activation_reset_revoke_sessions()
    {
        await using var fixture = await ApiFixture.Create();
        using var admin = await fixture.Admin();
        var me = await Browser.Json(await admin.Send("/api/auth/me"));
        var ownId = me.GetProperty("user").GetProperty("id").GetString();
        Assert.Equal(HttpStatusCode.Conflict, (await admin.Mutate("/api/admin/users/" + ownId,
            new { name = "Admin", role = "caixa", active = true, adminPassword = fixture.AdminPassword }, HttpMethod.Put)).StatusCode);
        var email = Guid.NewGuid().ToString("N") + "@example.test";
        var temporary = "Temporary!" + Guid.NewGuid().ToString("N");
        var createBody = new { name = "Pessoa", email, role = "lavador", temporaryPassword = temporary, adminPassword = "wrong-password" };
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.Mutate("/api/admin/users", createBody)).StatusCode);
        var created = await Browser.Json(await admin.Mutate("/api/admin/users", new { name = "Pessoa", email, role = "lavador", temporaryPassword = temporary, adminPassword = fixture.AdminPassword }));
        var id = created.GetProperty("id").GetString();
        using var employee = fixture.Browser();
        await employee.Login(email, temporary);
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/users/" + id, new { name = "Pessoa", role = "caixa", active = true, adminPassword = fixture.AdminPassword }, HttpMethod.Put)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Send("/api/auth/me")).StatusCode);
        Assert.Equal("caixa", (await Browser.Json(await employee.Login(email, temporary))).GetProperty("user").GetProperty("role").GetString());
        var reset = "Reset!" + Guid.NewGuid().ToString("N");
        Assert.Equal(HttpStatusCode.NoContent, (await admin.Mutate("/api/admin/users/" + id + "/reset-password", new { temporaryPassword = reset, adminPassword = fixture.AdminPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Login(email, temporary)).StatusCode);
        Assert.True((await Browser.Json(await employee.Login(email, reset))).GetProperty("user").GetProperty("mustChangePassword").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await admin.Mutate("/api/admin/users/" + id, new { name = "Pessoa", role = "caixa", active = false, adminPassword = fixture.AdminPassword }, HttpMethod.Put)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Send("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await employee.Login(email, reset)).StatusCode);
    }
}
