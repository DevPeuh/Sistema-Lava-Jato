using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace LavaJato.Api;

public static class Maintenance
{
    // O lock transacional do PostgreSQL serializa o bootstrap e as regras do administrador.
    public static Task<int> Lock(AuthDbContext db, CancellationToken cancellation = default) =>
        db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(741205983)", cancellation);

    public static async Task BootstrapAsync(IServiceProvider services, string? email, string? name, string? password)
        => await BootstrapCoreAsync(services, email, name, password, skipExisting: false);

    public static async Task BootstrapIfEmptyAsync(IServiceProvider services, string? email, string? name, string? password)
        => await BootstrapCoreAsync(services, email, name, password, skipExisting: true);

    private static async Task BootstrapCoreAsync(IServiceProvider services, string? email, string? name, string? password, bool skipExisting)
    {
        var db = services.GetRequiredService<AuthDbContext>();
        var users = services.GetRequiredService<UserManager<AppUser>>();
        var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await Lock(db);
        if (await db.Users.AnyAsync(x => x.Role == "admin"))
        {
            if (skipExisting) return;
            throw new InvalidOperationException("Bootstrap já consumido. Use o comando local de recuperação de dispositivo.");
        }
        if (!Validation.ValidEmail(email) || !Validation.ValidName(name) || !Validation.ValidPasswordInput(password))
            throw new InvalidOperationException("Configure Bootstrap__Email, Bootstrap__Name e Bootstrap__Password válidos por ambiente.");
        foreach (var role in Validation.Roles)
            if (!await roles.RoleExistsAsync(role)) Ensure(await roles.CreateAsync(new IdentityRole(role)));
        var user = new AppUser { UserName = email!.Trim(), Email = email.Trim(), Name = name!.Trim(), Role = "admin", BootstrapDeviceAvailable = true };
        Ensure(await users.CreateAsync(user, password!));
        Ensure(await users.AddToRoleAsync(user, "admin"));
        db.AuditEvents.Add(new() { Action = "bootstrap.created", SubjectId = user.Id, CreatedAt = services.GetRequiredService<TimeProvider>().GetUtcNow() });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public static async Task ApproveDeviceAsync(IServiceProvider services, string? deviceId)
    {
        if (!Guid.TryParse(deviceId, out var id)) throw new InvalidOperationException("Configure Device__Id com o ID pendente exibido ao administrador.");
        var db = services.GetRequiredService<AuthDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await Lock(db);
        var device = await db.Devices.Include(x => x.User).SingleOrDefaultAsync(x => x.Id == id);
        if (device is null || device.Status != "pending" || device.User.Role != "admin" || !device.User.Active)
            throw new InvalidOperationException("Recuperação exige um dispositivo pendente de administrador ativo.");
        device.Status = "approved";
        db.AuditEvents.Add(new() { Action = "recovery.device-approved", SubjectId = id.ToString(), CreatedAt = services.GetRequiredService<TimeProvider>().GetUtcNow() });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded) throw new ApiFailure(400, "Dados inválidos. Use email único e senha de 7 a 128 caracteres com maiúscula, minúscula, número e símbolo.");
    }
}

public static class Validation
{
    public static readonly string[] Roles = ["admin", "caixa", "lavador"];
    public static bool ValidName(string? value) => !string.IsNullOrWhiteSpace(value) && value.Trim().Length <= 120;
    public static bool ValidEmail(string? value) => value is { Length: > 3 and <= 254 } && new System.ComponentModel.DataAnnotations.EmailAddressAttribute().IsValid(value.Trim());
    public static bool ValidPasswordInput(string? value) => value is { Length: >= 7 and <= 128 };
    public static bool ValidRole(string? value) => value is not null && Roles.Contains(value, StringComparer.Ordinal);
}
