using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using LavaJato.Api;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace LavaJato.Api.Tests;

public sealed class ApiFixture : IAsyncDisposable
{
    private readonly string _schema = "auth_test_" + Guid.NewGuid().ToString("N");
    private readonly string _keys = Path.Combine(Path.GetTempPath(), "lava-auth-tests-" + Guid.NewGuid().ToString("N"));
    private readonly string _baseConnection;
    private readonly string _environment;
    private readonly Dictionary<string, string?> _settings;
    public string KeysPath => _keys;
    private string Connection => new NpgsqlConnectionStringBuilder(_baseConnection) { SearchPath = _schema }.ConnectionString;
    public readonly string InitialPassword = "Initial!" + Guid.NewGuid().ToString("N");
    public readonly string AdminPassword = "Changed!" + Guid.NewGuid().ToString("N");
    public readonly string AdminEmail = Guid.NewGuid().ToString("N") + "@example.test";
    public TestClock Clock { get; } = new();
    public WebApplicationFactory<Program> App { get; private set; } = null!;

    public ApiFixture(string environment = "Development", Dictionary<string, string?>? settings = null)
    {
        _environment = environment;
        _settings = settings ?? [];
        _baseConnection = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? throw new InvalidOperationException("Real PostgreSQL test configuration is required.");
        if (!new NpgsqlConnectionStringBuilder(_baseConnection).Database!.EndsWith("_test", StringComparison.Ordinal))
            throw new InvalidOperationException("Integration tests require a database ending in _test.");
    }

    private WebApplicationFactory<Program> NewFactory() => new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
    {
        builder.UseEnvironment(_environment);
        if (_settings.TryGetValue("Test:WebRoot", out var webRoot)) builder.UseWebRoot(webRoot!);
        var settings = new Dictionary<string, string?>(_settings)
        {
            ["ConnectionStrings:DefaultConnection"] = Connection,
            ["DataProtection:KeysPath"] = _keys,
            ["Bootstrap:Email"] = AdminEmail,
            ["Bootstrap:Name"] = "Administrador",
            ["Bootstrap:Password"] = InitialPassword
        };
        // UseSetting fornece a configuração inicial do Program e também a da injeção de dependência.
        foreach (var (key, value) in settings) builder.UseSetting(key, value);
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(settings));
        builder.ConfigureServices(services =>
        {
            services.AddSingleton<TimeProvider>(Clock);
            if (_settings.TryGetValue("Test:RemoteIp", out var peer)) services.AddSingleton<IStartupFilter>(new RemotePeerFilter(IPAddress.Parse(peer!)));
        });
    });

    public static async Task<ApiFixture> Create(string environment = "Development", Dictionary<string, string?>? settings = null)
    {
        var fixture = new ApiFixture(environment, settings);
        await using var connection = new NpgsqlConnection(fixture._baseConnection);
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var create = new NpgsqlCommand($"CREATE SCHEMA \"{fixture._schema}\"", connection);
        await create.ExecuteNonQueryAsync(TestContext.Current.CancellationToken);
        fixture.App = fixture.NewFactory();
        await using var scope = fixture.App.Services.CreateAsyncScope();
        if (settings?.GetValueOrDefault("Deployment:InitializeDatabase") != "true")
        {
            await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Database.MigrateAsync(TestContext.Current.CancellationToken);
            await Maintenance.BootstrapAsync(scope.ServiceProvider, fixture.AdminEmail, "Administrador", fixture.InitialPassword);
        }
        return fixture;
    }

    public Browser Browser(bool https = true) => new(App.CreateClient(new() { BaseAddress = new Uri(https ? "https://localhost" : "http://localhost"), HandleCookies = false }));

    public async Task<Browser> Admin()
    {
        var browser = Browser();
        await browser.Login(AdminEmail, InitialPassword, true);
        await browser.Mutate("/api/auth/change-password", new { currentPassword = InitialPassword, newPassword = AdminPassword });
        return browser;
    }

    public async Task Restart()
    {
        await App.DisposeAsync();
        App = NewFactory();
    }

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        NpgsqlConnection.ClearAllPools();
        await using var connection = new NpgsqlConnection(_baseConnection);
        await connection.OpenAsync();
        await using var drop = new NpgsqlCommand($"DROP SCHEMA \"{_schema}\" CASCADE", connection);
        await drop.ExecuteNonQueryAsync();
        if (Directory.Exists(_keys)) Directory.Delete(_keys, true);
    }
}

internal sealed class RemotePeerFilter(IPAddress peer) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use((context, continuation) =>
        {
            context.Connection.RemoteIpAddress = peer;
            return continuation();
        });
        next(app);
    };
}

public sealed class TestClock : TimeProvider
{
    private DateTimeOffset _now = DateTimeOffset.UtcNow;
    public override DateTimeOffset GetUtcNow() => _now;
    public void Advance(TimeSpan by) => _now += by;
}

public sealed class Browser(HttpClient client) : IDisposable
{
    public CookieContainer Cookies { get; } = new();
    public async Task<HttpResponseMessage> Send(string path, HttpMethod? method = null, object? body = null, string? token = null)
    {
        using var request = new HttpRequestMessage(method ?? HttpMethod.Get, path);
        request.Headers.TryAddWithoutValidation("Cookie", Cookies.GetCookieHeader(client.BaseAddress!));
        if (token is not null) request.Headers.TryAddWithoutValidation("X-CSRF-Token", token);
        if (body is not null) request.Content = JsonContent.Create(body);
        var response = await client.SendAsync(request, TestContext.Current.CancellationToken);
        if (response.Headers.TryGetValues("Set-Cookie", out var cookies))
            foreach (var cookie in cookies) Cookies.SetCookies(client.BaseAddress!, cookie);
        return response;
    }
    public async Task<HttpResponseMessage> Mutate(string path, object body, HttpMethod? method = null)
    {
        var tokenResponse = await Send("/api/auth/csrf");
        Assert.Equal(HttpStatusCode.OK, tokenResponse.StatusCode);
        var token = (await Json(tokenResponse)).GetProperty("token").GetString();
        return await Send(path, method ?? HttpMethod.Post, body, token);
    }
    public Task<HttpResponseMessage> Login(string email, string password, bool rememberMe = false) =>
        Mutate("/api/auth/login", new { email, password, rememberMe, deviceName = "Navegador de teste" });
    public static async Task<JsonElement> Json(HttpResponseMessage response) =>
        (await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), cancellationToken: TestContext.Current.CancellationToken)).RootElement.Clone();
    public void Dispose() => client.Dispose();
}
