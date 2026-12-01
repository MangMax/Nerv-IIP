using System.Buffers;
using System.Text;
using System.Text.Json;
using Nerv.IIP.Contracts.IntegrationEvents;

namespace Nerv.IIP.Messaging.CAP;

public static class ForensicJson
{
    private const int MaxDepth = 32;

    public static string Serialize(object? value)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            WriteValue(writer, value, 0, new HashSet<object>(ReferenceEqualityComparer.Instance));
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    /// <summary>
    /// Last-resort dead-letter body: only the <see cref="IIntegrationEventEnvelope"/> scalar members (each read
    /// defensively) plus the two failures that got us here. Built with the raw writer so nothing here can throw
    /// for a reason that depends on the payload.
    /// </summary>
    public static string SerializeIdentityOnly(IIntegrationEventEnvelope integrationEvent, Exception typedFailure, Exception forensicFailure)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            WriteIdentity(writer, "eventId", () => integrationEvent.EventId);
            WriteIdentity(writer, "eventType", () => integrationEvent.EventType);
            WriteIdentity(writer, "eventVersion", () => integrationEvent.EventVersion.ToString(System.Globalization.CultureInfo.InvariantCulture));
            WriteIdentity(writer, "occurredAtUtc", () => integrationEvent.OccurredAtUtc.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
            WriteIdentity(writer, "sourceService", () => integrationEvent.SourceService);
            WriteIdentity(writer, "correlationId", () => integrationEvent.CorrelationId);
            WriteIdentity(writer, "causationId", () => integrationEvent.CausationId);
            WriteIdentity(writer, "organizationId", () => integrationEvent.OrganizationId);
            WriteIdentity(writer, "environmentId", () => integrationEvent.EnvironmentId);
            WriteIdentity(writer, "actor", () => integrationEvent.Actor);
            WriteIdentity(writer, "idempotencyKey", () => integrationEvent.IdempotencyKey);
            writer.WriteString("payload", "<unserializable>");
            writer.WriteString("typedSerializationFailure", Describe(typedFailure));
            writer.WriteString("forensicSerializationFailure", Describe(forensicFailure));
            writer.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    private static void WriteIdentity(Utf8JsonWriter writer, string name, Func<string?> read)
    {
        string? value;
        try
        {
            value = read();
        }
        catch (Exception exception)
        {
            value = $"<unreadable: {exception.GetType().Name}>";
        }

        writer.WriteString(name, value);
    }

    private static string Describe(Exception exception) => $"{exception.GetType().Name}: {exception.Message}";

    private static void WriteValue(Utf8JsonWriter writer, object? value, int depth, HashSet<object> ancestors)
    {
        switch (value)
        {
            case null:
                writer.WriteNullValue();
                return;
            case string text:
                writer.WriteStringValue(text);
                return;
            case bool boolean:
                writer.WriteBooleanValue(boolean);
                return;
            case float single:
                WriteFloating(writer, single, float.IsFinite(single));
                return;
            case double @double:
                WriteFloating(writer, @double, double.IsFinite(@double));
                return;
            case byte or sbyte or short or ushort or int or uint or long or ulong or decimal:
                writer.WriteRawValue(Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture)!, skipInputValidation: false);
                return;
            case DateTimeOffset dateTimeOffset:
                writer.WriteStringValue(dateTimeOffset);
                return;
            case DateTime dateTime:
                writer.WriteStringValue(dateTime);
                return;
            case DateOnly dateOnly:
                writer.WriteStringValue(dateOnly.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
                return;
            case TimeOnly timeOnly:
                writer.WriteStringValue(timeOnly.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
                return;
            case TimeSpan timeSpan:
                writer.WriteStringValue(timeSpan.ToString("c", System.Globalization.CultureInfo.InvariantCulture));
                return;
            case Guid guid:
                writer.WriteStringValue(guid);
                return;
            case Enum enumeration:
                writer.WriteStringValue(enumeration.ToString());
                return;
            case JsonElement element:
                element.WriteTo(writer);
                return;
            case byte[] bytes:
                writer.WriteBase64StringValue(bytes);
                return;
            // 框架/反射类型不展开：`Type`/`MemberInfo` 的反射图深不见底（展开到 OOM），`Uri`/`Exception`/`Delegate`
            // 等展开后体积失控且无取证价值；统一写 ToString。
            case Type or System.Reflection.MemberInfo or System.Reflection.Assembly or Uri or Exception or Delegate
                or System.Globalization.CultureInfo or System.Text.RegularExpressions.Regex or Version or Stream:
                writer.WriteStringValue(Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture));
                return;
        }

        if (depth >= MaxDepth || !ancestors.Add(value))
        {
            writer.WriteStringValue($"<{value.GetType().Name}: depth or cycle limit>");
            return;
        }

        try
        {
            switch (value)
            {
                case System.Collections.IDictionary dictionary:
                    WriteDictionary(writer, dictionary, depth, ancestors);
                    return;
                case System.Collections.IEnumerable enumerable:
                    WriteEnumerable(writer, enumerable, depth, ancestors);
                    return;
            }

            writer.WriteStartObject();
            foreach (var property in value.GetType().GetProperties(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance))
            {
                if (!property.CanRead || property.GetIndexParameters().Length > 0)
                {
                    continue;
                }

                object? propertyValue;
                try
                {
                    propertyValue = property.GetValue(value);
                }
                catch (Exception exception)
                {
                    propertyValue = $"<unreadable: {exception.GetType().Name}>";
                }

                writer.WritePropertyName(JsonNamingPolicy.CamelCase.ConvertName(property.Name));
                WriteValue(writer, propertyValue, depth + 1, ancestors);
            }

            writer.WriteEndObject();
        }
        finally
        {
            ancestors.Remove(value);
        }
    }

    private static void WriteFloating(Utf8JsonWriter writer, double value, bool isFinite)
    {
        // NaN / ±Infinity 不是 JSON 数字，writer 不放行；显式写成字符串。
        if (isFinite)
        {
            writer.WriteNumberValue(value);
        }
        else
        {
            writer.WriteStringValue(value.ToString(System.Globalization.CultureInfo.InvariantCulture));
        }
    }

    private static void WriteDictionary(Utf8JsonWriter writer, System.Collections.IDictionary dictionary, int depth, HashSet<object> ancestors)
    {
        writer.WriteStartObject();
        var seenNames = new HashSet<string>(StringComparer.Ordinal);
        try
        {
            foreach (System.Collections.DictionaryEntry entry in dictionary)
            {
                var name = Convert.ToString(entry.Key, System.Globalization.CultureInfo.InvariantCulture) ?? "null";
                // 两个键 ToString 相同会产出重复属性名，jsonb 会静默丢前者：冲突时追加序号。
                var unique = name;
                for (var suffix = 2; !seenNames.Add(unique); suffix++)
                {
                    unique = $"{name}#{suffix}";
                }

                writer.WritePropertyName(unique);
                WriteValue(writer, entry.Value, depth + 1, ancestors);
            }
        }
        catch (Exception exception)
        {
            writer.WriteString("<enumeration failed>", $"{exception.GetType().Name}: {exception.Message}");
        }

        writer.WriteEndObject();
    }

    private static void WriteEnumerable(Utf8JsonWriter writer, System.Collections.IEnumerable enumerable, int depth, HashSet<object> ancestors)
    {
        writer.WriteStartArray();
        try
        {
            foreach (var item in enumerable)
            {
                WriteValue(writer, item, depth + 1, ancestors);
            }
        }
        catch (Exception exception)
        {
            // 枚举中途抛（惰性序列、已释放的 reader 等）：保留已写出的元素，追加失败说明，不让整份取证丢失。
            writer.WriteStringValue($"<enumeration failed: {exception.GetType().Name}: {exception.Message}>");
        }

        writer.WriteEndArray();
    }
}
