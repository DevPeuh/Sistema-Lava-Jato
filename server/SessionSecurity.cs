using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace LavaJato.Api;

public static class SessionSecurity
{
    public const string Scheme = "LavaSession";
    public const string AuthCookie = "lava.auth";
    public const string DeviceCookie = "lava.device";
    public const string CurrentSession = "LavaSession";
    public static string RandomCredential() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
    public static string Hash(string credential) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(credential)));
    public static LoginSession Current(HttpContext context) => (LoginSession)context.Items[CurrentSession]!;
    public static ClaimsPrincipal Principal(LoginSession session) => new(new ClaimsIdentity(new[]
    {
        new Claim(ClaimTypes.NameIdentifier, session.UserId),
        new Claim(ClaimTypes.Name, session.User.Name),
        new Claim(ClaimTypes.Role, session.User.Role),
        new Claim("sid", session.Id.ToString()),
        new Claim("stamp", session.SecurityStamp),
        new Claim("deviceApproved", (session.Device.Status == "approved").ToString()),
        new Claim("passwordChanged", (!session.User.MustChangePassword).ToString())
    }, Scheme));

    public static async Task IssueCookie(HttpContext context, LoginSession session)
    {
        await context.SignInAsync(Scheme, Principal(session), new AuthenticationProperties
        {
            IsPersistent = session.RememberMe,
            IssuedUtc = session.CreatedAt,
            ExpiresUtc = session.ExpiresAt,
            AllowRefresh = false
        });
    }
}

public sealed class SessionCookieEvents(AuthDbContext db, UserManager<AppUser> users, TimeProvider clock) : CookieAuthenticationEvents
{
    public override async Task ValidatePrincipal(CookieValidatePrincipalContext context)
    {
        if (!Guid.TryParse(context.Principal?.FindFirstValue("sid"), out var id))
        {
            context.RejectPrincipal();
            return;
        }
        var session = await db.Sessions.Include(x => x.User).Include(x => x.Device).ThenInclude(x => x.User)
            .SingleOrDefaultAsync(x => x.Id == id, context.HttpContext.RequestAborted);
        var credential = context.Request.Cookies[SessionSecurity.DeviceCookie];
        if (session is null || session.RevokedAt is not null || session.ExpiresAt <= clock.GetUtcNow()
            || !session.User.Active || session.Device.Status == "revoked" || session.Device.UserId != session.UserId
            || session.SecurityStamp != session.User.SecurityStamp || session.SecurityStamp != context.Principal!.FindFirstValue("stamp")
            || session.UserId != context.Principal.FindFirstValue(ClaimTypes.NameIdentifier)
            || string.IsNullOrEmpty(credential) || credential.Length > 128 || SessionSecurity.Hash(credential) != session.Device.CredentialHash
            || !await users.IsInRoleAsync(session.User, session.User.Role))
        {
            context.RejectPrincipal();
            return;
        }
        // A autorização sempre usa o estado durável atualizado, inclusive a aprovação do dispositivo.
        context.ReplacePrincipal(SessionSecurity.Principal(session));
        context.ShouldRenew = false;
        context.HttpContext.Items[SessionSecurity.CurrentSession] = session;
        if (session.Device.LastSeenAt < clock.GetUtcNow().AddMinutes(-1))
        {
            session.Device.LastSeenAt = clock.GetUtcNow();
            await db.SaveChangesAsync(context.HttpContext.RequestAborted);
        }
    }

    public override Task RedirectToLogin(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return context.Response.WriteAsJsonAsync(new { message = "Autenticação necessária." });
    }
    public override Task RedirectToAccessDenied(RedirectContext<CookieAuthenticationOptions> context)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return context.Response.WriteAsJsonAsync(new { message = "Acesso não autorizado. Verifique o cargo, dispositivo e senha inicial." });
    }
}
