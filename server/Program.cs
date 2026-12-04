using System.Threading.RateLimiting;
using LavaJato.Api;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

var command = args.FirstOrDefault(x => x is "migrate" or "bootstrap" or "approve-device");
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 32 * 1024);
builder.Logging.AddFilter("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Warning);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddDbContext<AuthDbContext>(options => options.UseNpgsql(
    builder.Configuration.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Configure ConnectionStrings__DefaultConnection com PostgreSQL.")));
ProductionHosting.ConfigureDataProtection(builder.Services, builder.Configuration);
var useForwardedHeaders = ProductionHosting.ConfigureForwardedHeaders(builder.Services, builder.Configuration);
builder.Services.AddIdentityCore<AppUser>(options =>
{
    options.User.RequireUniqueEmail = true;
    options.Password.RequiredLength = 7;
    options.Password.RequiredUniqueChars = 4;
    options.Password.RequireDigit = true;
    options.Password.RequireLowercase = true;
    options.Password.RequireUppercase = true;
    options.Password.RequireNonAlphanumeric = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
    options.Lockout.AllowedForNewUsers = true;
}).AddRoles<IdentityRole>().AddEntityFrameworkStores<AuthDbContext>().AddSignInManager().AddDefaultTokenProviders();
builder.Services.AddScoped<SessionCookieEvents>();
builder.Services.AddAuthentication(SessionSecurity.Scheme).AddCookie(SessionSecurity.Scheme, options =>
{
    options.Cookie.Name = SessionSecurity.AuthCookie;
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.Cookie.Path = "/";
    options.SlidingExpiration = false;
    options.ExpireTimeSpan = TimeSpan.FromHours(12);
    options.EventsType = typeof(SessionCookieEvents);
});
builder.Services.AddOptions<CookieAuthenticationOptions>(SessionSecurity.Scheme)
    .Configure<TimeProvider>((options, clock) => options.TimeProvider = clock);
builder.Services.AddAuthorization(options => options.AddPolicy("AdminReady", policy => policy
    .RequireAuthenticatedUser().RequireRole("admin").RequireClaim("deviceApproved", bool.TrueString).RequireClaim("passwordChanged", bool.TrueString)));
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-Token";
    options.Cookie.Name = "lava.csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.Path = "/";
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local", _ => new FixedWindowRateLimiterOptions { PermitLimit = 240, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));
    options.OnRejected = (context, cancellation) => new ValueTask(context.HttpContext.Response.WriteAsJsonAsync(new { message = "Muitas tentativas. Aguarde e tente novamente." }, cancellation));
});

var app = builder.Build();
if (command is not null)
{
    await using var scope = app.Services.CreateAsyncScope();
    try
    {
        if (command == "migrate") await scope.ServiceProvider.GetRequiredService<AuthDbContext>().Database.MigrateAsync();
        else if (command == "bootstrap") await Maintenance.BootstrapAsync(scope.ServiceProvider, app.Configuration["Bootstrap:Email"], app.Configuration["Bootstrap:Name"], app.Configuration["Bootstrap:Password"]);
        else await Maintenance.ApproveDeviceAsync(scope.ServiceProvider, app.Configuration["Device:Id"]);
        Console.WriteLine("Comando local concluído.");
    }
    catch (Exception exception) when (exception is InvalidOperationException or ApiFailure)
    {
        Console.Error.WriteLine(exception.Message);
        Environment.ExitCode = 1;
    }
    return;
}

if (builder.Configuration.GetValue<bool>("Deployment:InitializeDatabase"))
    await ProductionHosting.InitializeDatabaseAsync(app.Services, app.Configuration);
if (useForwardedHeaders) app.UseForwardedHeaders();
app.Use(async (context, next) =>
{
    context.Response.Headers.CacheControl = "no-store";
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.XFrameOptions = "DENY";
    context.Response.Headers.ContentSecurityPolicy = ProductionHosting.ContentSecurityPolicy;
    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    var healthProbe = HttpMethods.IsGet(context.Request.Method) && context.Request.Path == "/api/health";
    if (!app.Environment.IsDevelopment() && !context.Request.IsHttps && !healthProbe)
    {
        context.Response.StatusCode = 400;
        await context.Response.WriteAsJsonAsync(new { message = "HTTPS é obrigatório." });
        return;
    }
    try { await next(); }
    catch (ApiFailure failure)
    {
        context.Response.StatusCode = failure.StatusCode;
        await context.Response.WriteAsJsonAsync(new { message = failure.Message });
    }
    catch (BadHttpRequestException)
    {
        context.Response.StatusCode = 400;
        await context.Response.WriteAsJsonAsync(new { message = "Requisição inválida." });
    }
    catch (Exception exception)
    {
        app.Logger.LogError("Request failed with {ExceptionType}", exception.GetType().Name);
        context.Response.StatusCode = 500;
        await context.Response.WriteAsJsonAsync(new { message = "Não foi possível concluir a operação." });
    }
});
app.UseRateLimiter();
app.UseAuthentication();
app.Use(async (context, next) =>
{
    if (HttpMethods.IsPost(context.Request.Method) || HttpMethods.IsPut(context.Request.Method) || HttpMethods.IsDelete(context.Request.Method) || HttpMethods.IsPatch(context.Request.Method))
    {
        try { await context.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context); }
        catch (AntiforgeryValidationException)
        {
            context.Response.StatusCode = 400;
            await context.Response.WriteAsJsonAsync(new { message = "Verificação de segurança inválida. Atualize a página e tente novamente." });
            return;
        }
    }
    await next();
});
app.UseAuthorization();
app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
app.MapAuthEndpoints();
ProductionHosting.MapFrontend(app);
app.Run();
public partial class Program;
