namespace LavaJato.Api;

public sealed record UserDto(string Id, string Name, string Email, string Role, bool Active, bool MustChangePassword)
{
    public static UserDto From(AppUser user) => new(user.Id, user.Name, user.Email!, user.Role, user.Active, user.MustChangePassword);
}
public sealed record DeviceDto(Guid Id, string UserId, string UserName, string Name, string Status, DateTimeOffset CreatedAt, DateTimeOffset LastSeenAt)
{
    public static DeviceDto From(BrowserDevice device) => new(device.Id, device.UserId, device.User.Name, device.Name, device.Status, device.CreatedAt, device.LastSeenAt);
}
public sealed record SessionDto(UserDto User, DeviceDto Device, DateTimeOffset ExpiresAt, bool RememberMe)
{
    public static SessionDto From(LoginSession session) => new(UserDto.From(session.User), DeviceDto.From(session.Device), session.ExpiresAt, session.RememberMe);
}
public sealed record LoginRequest(string? Email, string? Password, bool RememberMe, string? DeviceName);
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);
public sealed record CreateUserRequest(string? Name, string? Email, string? Role, string? TemporaryPassword, string? AdminPassword);
public sealed record UpdateUserRequest(string? Name, string? Role, bool Active, string? AdminPassword);
public sealed record ResetPasswordRequest(string? TemporaryPassword, string? AdminPassword);
public sealed record ConfirmRequest(string? AdminPassword);

public sealed class ApiFailure(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
