using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Npgsql;
using Xunit;

namespace LavaJato.Api.Tests;

public sealed class ContractSmokeTests
{
    [Fact]
    public async Task Authentication_contract_starts_with_real_PostgreSql_and_anonymous_csrf()
    {
        var connectionString = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? throw new InvalidOperationException("Real PostgreSQL ConnectionStrings__DefaultConnection is required.");
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        await using var version = new NpgsqlCommand("SHOW server_version", connection);
        Assert.StartsWith("17.", (string)(await version.ExecuteScalarAsync(TestContext.Current.CancellationToken))!);
        await using var app = new WebApplicationFactory<Program>();
        using var client = app.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        var csrf = await client.GetAsync("/api/auth/csrf", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, csrf.StatusCode);
        Assert.Contains("httponly", string.Join(";", csrf.Headers.GetValues("Set-Cookie")).ToLowerInvariant());
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me", TestContext.Current.CancellationToken)).StatusCode);
    }
}
