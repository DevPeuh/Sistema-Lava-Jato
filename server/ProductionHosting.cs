using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;

namespace LavaJato.Api;

public static class ProductionHosting
{
    // Estilos inline ainda são necessários para as larguras dinâmicas dos gráficos do React.
    // Os scripts são externos, então script-src nunca precisa de unsafe-inline ou unsafe-eval.
    public const string ContentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

    public static void ConfigureDataProtection(IServiceCollection services, IConfiguration configuration)
    {
        var protection = services.AddDataProtection().SetApplicationName("LavaJato.Auth.v1");
        var provider = configuration["DataProtection:Provider"] ?? "FileSystem";
        if (provider == "FileSystem")
        {
            protection.PersistKeysToFileSystem(new DirectoryInfo(configuration["DataProtection:KeysPath"]
                ?? throw new InvalidOperationException("Configure DataProtection__KeysPath fora do repositório público.")));
            return;
        }
        if (provider != "Postgres") throw new InvalidOperationException("DataProtection__Provider deve ser FileSystem ou Postgres.");
        var encodedCertificate = configuration["DataProtection:CertificateBase64"];
        if (string.IsNullOrWhiteSpace(encodedCertificate))
            throw new InvalidOperationException("Configure DataProtection__CertificateBase64 com certificado PFX privado para o keyring Postgres.");
        X509Certificate2 certificate;
        try
        {
            certificate = X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(encodedCertificate),
                configuration["DataProtection:CertificatePassword"], X509KeyStorageFlags.EphemeralKeySet);
            using var rsa = certificate.GetRSAPublicKey();
            if (!certificate.HasPrivateKey || rsa is null)
            {
                certificate.Dispose();
                throw new InvalidOperationException("DataProtection__CertificateBase64 exige certificado RSA com chave privada.");
            }
        }
        catch (Exception error) when (error is FormatException or CryptographicException)
        {
            throw new InvalidOperationException("DataProtection__CertificateBase64 ou CertificatePassword inválido.");
        }
        protection.PersistKeysToDbContext<AuthDbContext>().ProtectKeysWithCertificate(certificate);
    }

    public static bool ConfigureForwardedHeaders(IServiceCollection services, IConfiguration configuration)
    {
        if (configuration.GetValue<bool>("ASPNETCORE_FORWARDEDHEADERS_ENABLED"))
            throw new InvalidOperationException("Use ForwardedHeaders__Enabled e KnownProxies/KnownNetworks explícitos; ASPNETCORE_FORWARDEDHEADERS_ENABLED não é permitido.");
        if (!configuration.GetValue<bool>("ForwardedHeaders:Enabled")) return false;
        var proxies = configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [];
        var networks = configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? [];
        if (proxies.Length + networks.Length == 0)
            throw new InvalidOperationException("Configure ForwardedHeaders__KnownProxies ou KnownNetworks com os IPs/CIDRs de entrada do proxy confiável.");
        var parsedProxies = proxies.Select(value => IPAddress.TryParse(value, out var address) &&
            !address.Equals(IPAddress.Any) && !address.Equals(IPAddress.IPv6Any) ? address :
            throw new InvalidOperationException("ForwardedHeaders__KnownProxies contém IP inválido.")).ToArray();
        var parsedNetworks = networks.Select(value => System.Net.IPNetwork.TryParse(value, out var network) && network.PrefixLength > 0 ? network :
            throw new InvalidOperationException("ForwardedHeaders__KnownNetworks contém CIDR inválido ou irrestrito.")).ToArray();
        var limit = configuration.GetValue<int?>("ForwardedHeaders:ForwardLimit") ?? 1;
        if (limit is < 1 or > 5) throw new InvalidOperationException("ForwardedHeaders__ForwardLimit deve estar entre 1 e 5.");
        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = limit;
            options.RequireHeaderSymmetry = true;
            foreach (var proxy in parsedProxies) options.KnownProxies.Add(proxy);
            foreach (var network in parsedNetworks) options.KnownIPNetworks.Add(network);
        });
        return true;
    }

    public static async Task InitializeDatabaseAsync(IServiceProvider services, IConfiguration configuration)
    {
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Database.MigrateAsync();
        await Maintenance.BootstrapIfEmptyAsync(scope.ServiceProvider, configuration["Bootstrap:Email"], configuration["Bootstrap:Name"], configuration["Bootstrap:Password"]);
    }

    public static void MapFrontend(WebApplication app)
    {
        var index = Path.Combine(app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"), "index.html");
        if (!File.Exists(index)) return;
        app.UseWhen(context => !context.Request.Path.StartsWithSegments("/api"), frontend => frontend.UseStaticFiles());
        app.MapFallback(async context =>
        {
            if (context.Request.Path.StartsWithSegments("/api") || Path.HasExtension(context.Request.Path.Value) ||
                !(HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)))
            {
                context.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            context.Response.ContentType = "text/html; charset=utf-8";
            await context.Response.SendFileAsync(index);
        });
    }
}
