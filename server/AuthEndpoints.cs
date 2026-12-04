using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace LavaJato.Api;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this WebApplication app)
    {
        var auth = app.MapGroup("/api/auth");
        auth.MapGet("/csrf", (HttpContext context, Microsoft.AspNetCore.Antiforgery.IAntiforgery antiforgery) =>
            Results.Ok(new { token = antiforgery.GetAndStoreTokens(context).RequestToken }));
        auth.MapGet("/me", (HttpContext context) => Results.Ok(SessionDto.From(SessionSecurity.Current(context)))).RequireAuthorization();
        auth.MapPost("/login", Login).RequireRateLimiting("login");
        auth.MapPost("/logout", async (HttpContext context, AuthDbContext db, TimeProvider clock) =>
        {
            var session = SessionSecurity.Current(context);
            session.RevokedAt = clock.GetUtcNow();
            Audit(db, "session.logout", session.UserId, session.Id.ToString(), clock);
            await db.SaveChangesAsync(context.RequestAborted);
            await context.SignOutAsync(SessionSecurity.Scheme);
            return Results.NoContent();
        }).RequireAuthorization();
        auth.MapPost("/change-password", ChangePassword).RequireAuthorization();

        var admin = app.MapGroup("/api/admin").RequireAuthorization("AdminReady");
        admin.MapGet("/users", async (AuthDbContext db, CancellationToken ct) =>
            Results.Ok((await db.Users.AsNoTracking().OrderBy(x => x.Name).ToListAsync(ct)).Select(UserDto.From)));
        admin.MapPost("/users", CreateUser);
        admin.MapPut("/users/{id}", UpdateUser);
        admin.MapPost("/users/{id}/reset-password", ResetPassword);
        admin.MapGet("/devices", async (AuthDbContext db, CancellationToken ct) =>
            Results.Ok((await db.Devices.Include(x => x.User).AsNoTracking().OrderByDescending(x => x.CreatedAt).ToListAsync(ct)).Select(DeviceDto.From)));
        admin.MapPost("/devices/{id:guid}/approve", (Guid id, ConfirmRequest request, HttpContext context, AuthDbContext db, SignInManager<AppUser> signIn, TimeProvider clock) =>
            SetDevice(id, "approved", request, context, db, signIn, clock));
        admin.MapPost("/devices/{id:guid}/revoke", (Guid id, ConfirmRequest request, HttpContext context, AuthDbContext db, SignInManager<AppUser> signIn, TimeProvider clock) =>
            SetDevice(id, "revoked", request, context, db, signIn, clock));
    }

    private static async Task<IResult> Login(LoginRequest request, HttpContext context, AuthDbContext db,
        UserManager<AppUser> users, SignInManager<AppUser> signIn, TimeProvider clock, IWebHostEnvironment environment)
    {
        if (!Validation.ValidEmail(request.Email) || request.Password is not { Length: > 0 and <= 128 }
            || request.DeviceName is { Length: > 120 }) throw new ApiFailure(400, "Informe email, senha e nome de dispositivo válidos.");
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        var user = await users.FindByEmailAsync(request.Email!.Trim());
        var valid = user is not null && user.Active && (await signIn.CheckPasswordSignInAsync(user, request.Password!, lockoutOnFailure: true)).Succeeded;
        if (!valid)
        {
            Audit(db, "login.failed", user?.Id, null, clock);
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);
            throw new ApiFailure(401, "Email ou senha inválidos, conta bloqueada ou temporariamente indisponível.");
        }
        var deviceCredential = context.Request.Cookies[SessionSecurity.DeviceCookie];
        BrowserDevice? device = null;
        if (deviceCredential is { Length: > 0 and <= 128 })
        {
            var hash = SessionSecurity.Hash(deviceCredential);
            device = await db.Devices.Include(x => x.User).SingleOrDefaultAsync(x => x.CredentialHash == hash, context.RequestAborted);
            if (device is not null && device.UserId != user!.Id) device = null;
            if (device?.Status == "revoked") throw new ApiFailure(403, "Dispositivo revogado. Solicite novo pareamento e aprovação ao administrador.");
        }
        var credential = SessionSecurity.RandomCredential();
        if (device is null)
        {
            device = new BrowserDevice
            {
                UserId = user!.Id, User = user, Name = string.IsNullOrWhiteSpace(request.DeviceName) ? "Navegador" : request.DeviceName.Trim(),
                Status = user.BootstrapDeviceAvailable ? "approved" : "pending", CreatedAt = clock.GetUtcNow(), LastSeenAt = clock.GetUtcNow()
            };
            user.BootstrapDeviceAvailable = false;
            db.Devices.Add(device);
        }
        device.CredentialHash = SessionSecurity.Hash(credential);
        device.LastSeenAt = clock.GetUtcNow();
        var session = NewSession(user!, device, clock.GetUtcNow(), clock.GetUtcNow().Add(request.RememberMe ? TimeSpan.FromDays(30) : TimeSpan.FromHours(12)), request.RememberMe);
        db.Sessions.Add(session);
        Audit(db, "login.succeeded", user!.Id, device.Id.ToString(), clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        context.Response.Cookies.Append(SessionSecurity.DeviceCookie, credential, new CookieOptions
        {
            HttpOnly = true, Secure = !environment.IsDevelopment() || context.Request.IsHttps,
            SameSite = SameSiteMode.Strict, Path = "/", IsEssential = true,
            Expires = clock.GetUtcNow().AddDays(365)
        });
        await SessionSecurity.IssueCookie(context, session);
        return Results.Ok(SessionDto.From(session));
    }

    private static async Task<IResult> ChangePassword(ChangePasswordRequest request, HttpContext context,
        AuthDbContext db, UserManager<AppUser> users, TimeProvider clock)
    {
        if (request.CurrentPassword is not { Length: > 0 and <= 128 } || !Validation.ValidPasswordInput(request.NewPassword)
            || request.CurrentPassword == request.NewPassword) throw new ApiFailure(400, "Informe a senha atual e uma nova senha diferente com 7 a 128 caracteres.");
        var current = SessionSecurity.Current(context);
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        await db.Entry(current.User).ReloadAsync(context.RequestAborted);
        if (!current.User.Active || current.SecurityStamp != current.User.SecurityStamp) throw new ApiFailure(401, "Sessão encerrada. Entre novamente.");
        Maintenance.Ensure(await users.ChangePasswordAsync(current.User, request.CurrentPassword!, request.NewPassword!));
        current.User.MustChangePassword = false;
        Maintenance.Ensure(await users.UpdateAsync(current.User));
        await RevokeUserSessions(db, current.UserId, clock.GetUtcNow(), context.RequestAborted);
        var replacement = NewSession(current.User, current.Device, clock.GetUtcNow(), current.ExpiresAt, current.RememberMe);
        db.Sessions.Add(replacement);
        Audit(db, "password.changed", current.UserId, current.UserId, clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        await SessionSecurity.IssueCookie(context, replacement);
        return Results.Ok(SessionDto.From(replacement));
    }

    private static async Task<IResult> CreateUser(CreateUserRequest request, HttpContext context, AuthDbContext db,
        UserManager<AppUser> users, SignInManager<AppUser> signIn, TimeProvider clock)
    {
        await Confirm(context, request.AdminPassword, signIn);
        if (!Validation.ValidName(request.Name) || !Validation.ValidEmail(request.Email) || !Validation.ValidRole(request.Role)
            || !Validation.ValidPasswordInput(request.TemporaryPassword)) throw new ApiFailure(400, "Nome, email, cargo e senha temporária válidos são obrigatórios.");
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        if (await users.FindByEmailAsync(request.Email!.Trim()) is not null) throw new ApiFailure(409, "Email já cadastrado.");
        var user = new AppUser { Name = request.Name!.Trim(), Email = request.Email.Trim(), UserName = request.Email.Trim(), Role = request.Role! };
        Maintenance.Ensure(await users.CreateAsync(user, request.TemporaryPassword!));
        Maintenance.Ensure(await users.AddToRoleAsync(user, user.Role));
        Audit(db, "user.created", SessionSecurity.Current(context).UserId, user.Id, clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        return Results.Created("/api/admin/users/" + user.Id, UserDto.From(user));
    }

    private static async Task<IResult> UpdateUser(string id, UpdateUserRequest request, HttpContext context,
        AuthDbContext db, UserManager<AppUser> users, SignInManager<AppUser> signIn, TimeProvider clock)
    {
        await Confirm(context, request.AdminPassword, signIn);
        if (!Validation.ValidName(request.Name) || !Validation.ValidRole(request.Role)) throw new ApiFailure(400, "Nome e cargo válidos são obrigatórios.");
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        var user = await users.FindByIdAsync(id) ?? throw new ApiFailure(400, "Funcionário não encontrado.");
        await db.Entry(user).ReloadAsync(context.RequestAborted);
        var losesAdmin = user.Role == "admin" && (request.Role != "admin" || !request.Active);
        if (id == SessionSecurity.Current(context).UserId && (request.Role != "admin" || !request.Active))
            throw new ApiFailure(409, "Não é permitido rebaixar ou desativar a própria conta.");
        if (losesAdmin && user.Active && await db.Users.CountAsync(x => x.Active && x.Role == "admin", context.RequestAborted) <= 1)
            throw new ApiFailure(409, "É necessário manter ao menos um administrador ativo.");
        var securityChanged = user.Role != request.Role || user.Active != request.Active;
        if (user.Role != request.Role)
        {
            Maintenance.Ensure(await users.RemoveFromRoleAsync(user, user.Role));
            Maintenance.Ensure(await users.AddToRoleAsync(user, request.Role!));
        }
        user.Name = request.Name!.Trim();
        user.Role = request.Role!;
        user.Active = request.Active;
        Maintenance.Ensure(await users.UpdateAsync(user));
        if (securityChanged)
        {
            Maintenance.Ensure(await users.UpdateSecurityStampAsync(user));
            await RevokeUserSessions(db, user.Id, clock.GetUtcNow(), context.RequestAborted);
        }
        Audit(db, "user.updated", SessionSecurity.Current(context).UserId, user.Id, clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        return Results.Ok(UserDto.From(user));
    }

    private static async Task<IResult> ResetPassword(string id, ResetPasswordRequest request, HttpContext context,
        AuthDbContext db, UserManager<AppUser> users, SignInManager<AppUser> signIn, TimeProvider clock)
    {
        await Confirm(context, request.AdminPassword, signIn);
        if (!Validation.ValidPasswordInput(request.TemporaryPassword)) throw new ApiFailure(400, "Informe uma senha temporária de 7 a 128 caracteres.");
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        var user = await users.FindByIdAsync(id) ?? throw new ApiFailure(400, "Funcionário não encontrado.");
        await db.Entry(user).ReloadAsync(context.RequestAborted);
        var token = await users.GeneratePasswordResetTokenAsync(user);
        Maintenance.Ensure(await users.ResetPasswordAsync(user, token, request.TemporaryPassword!));
        user.MustChangePassword = true;
        Maintenance.Ensure(await users.UpdateAsync(user));
        await RevokeUserSessions(db, user.Id, clock.GetUtcNow(), context.RequestAborted);
        Audit(db, "password.reset", SessionSecurity.Current(context).UserId, user.Id, clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        return Results.NoContent();
    }

    private static async Task<IResult> SetDevice(Guid id, string status, ConfirmRequest request, HttpContext context,
        AuthDbContext db, SignInManager<AppUser> signIn, TimeProvider clock)
    {
        await Confirm(context, request.AdminPassword, signIn);
        await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
        await Maintenance.Lock(db, context.RequestAborted);
        var device = await db.Devices.Include(x => x.User).SingleOrDefaultAsync(x => x.Id == id, context.RequestAborted)
            ?? throw new ApiFailure(400, "Dispositivo não encontrado.");
        await db.Entry(device).ReloadAsync(context.RequestAborted);
        if (status == "approved" && device.Status == "revoked") throw new ApiFailure(409, "Dispositivo revogado exige novo pareamento.");
        device.Status = status;
        if (status == "revoked") await db.Sessions.Where(x => x.DeviceId == id && x.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, clock.GetUtcNow()), context.RequestAborted);
        Audit(db, status == "approved" ? "device.approved" : "device.revoked", SessionSecurity.Current(context).UserId, id.ToString(), clock);
        await db.SaveChangesAsync(context.RequestAborted);
        await transaction.CommitAsync(context.RequestAborted);
        return Results.Ok(DeviceDto.From(device));
    }

    private static async Task Confirm(HttpContext context, string? password, SignInManager<AppUser> signIn)
    {
        if (password is not { Length: > 0 and <= 128 } || !(await signIn.CheckPasswordSignInAsync(SessionSecurity.Current(context).User, password, lockoutOnFailure: true)).Succeeded)
            throw new ApiFailure(403, "Confirmação da senha do administrador inválida.");
    }
    private static LoginSession NewSession(AppUser user, BrowserDevice device, DateTimeOffset now, DateTimeOffset expires, bool remember) =>
        new() { UserId = user.Id, User = user, DeviceId = device.Id, Device = device, SecurityStamp = user.SecurityStamp!, CreatedAt = Microseconds(now), ExpiresAt = Microseconds(expires), RememberMe = remember };
    // Os timestamps do PostgreSQL têm precisão de microssegundos. Emite a precisão durável imediatamente.
    private static DateTimeOffset Microseconds(DateTimeOffset value) => new(value.Ticks - value.Ticks % 10, value.Offset);
    private static Task<int> RevokeUserSessions(AuthDbContext db, string userId, DateTimeOffset now, CancellationToken ct) =>
        db.Sessions.Where(x => x.UserId == userId && x.RevokedAt == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), ct);
    private static void Audit(AuthDbContext db, string action, string? actor, string? subject, TimeProvider clock) =>
        db.AuditEvents.Add(new() { Action = action, ActorId = actor, SubjectId = subject, CreatedAt = clock.GetUtcNow() });
}
