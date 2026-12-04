using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace LavaJato.Api;

public sealed class AppUser : IdentityUser
{
    public string Name { get; set; } = "";
    public string Role { get; set; } = "lavador";
    public bool Active { get; set; } = true;
    public bool MustChangePassword { get; set; } = true;
    public bool BootstrapDeviceAvailable { get; set; }
}

public sealed class BrowserDevice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; } = "";
    public AppUser User { get; set; } = null!;
    public string Name { get; set; } = "";
    public string Status { get; set; } = "pending";
    public string CredentialHash { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
}

public sealed class LoginSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; } = "";
    public AppUser User { get; set; } = null!;
    public Guid DeviceId { get; set; }
    public BrowserDevice Device { get; set; } = null!;
    public string SecurityStamp { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public bool RememberMe { get; set; }
}

public sealed class AuditEvent
{
    public long Id { get; set; }
    public string Action { get; set; } = "";
    public string? ActorId { get; set; }
    public string? SubjectId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class AuthDbContext(DbContextOptions<AuthDbContext> options) : IdentityDbContext<AppUser>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();
    public DbSet<BrowserDevice> Devices => Set<BrowserDevice>();
    public DbSet<LoginSession> Sessions => Set<LoginSession>();
    public DbSet<AuditEvent> AuditEvents => Set<AuditEvent>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<AppUser>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.Property(x => x.Role).HasMaxLength(20);
            entity.ToTable(t => t.HasCheckConstraint("CK_User_Role", "\"Role\" IN ('admin','caixa','lavador')"));
        });
        builder.Entity<BrowserDevice>(entity =>
        {
            entity.Property(x => x.Name).HasMaxLength(120);
            entity.Property(x => x.Status).HasMaxLength(20);
            entity.Property(x => x.CredentialHash).HasMaxLength(64);
            entity.HasIndex(x => x.CredentialHash).IsUnique();
            entity.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.ToTable(t => t.HasCheckConstraint("CK_Device_Status", "\"Status\" IN ('pending','approved','revoked')"));
        });
        builder.Entity<LoginSession>(entity =>
        {
            entity.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(x => x.Device).WithMany().HasForeignKey(x => x.DeviceId).OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(x => new { x.UserId, x.RevokedAt });
            entity.HasIndex(x => x.DeviceId);
        });
        builder.Entity<AuditEvent>(entity =>
        {
            entity.Property(x => x.Action).HasMaxLength(80);
            entity.Property(x => x.ActorId).HasMaxLength(450);
            entity.Property(x => x.SubjectId).HasMaxLength(450);
        });
    }
}
