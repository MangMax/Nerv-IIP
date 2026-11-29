namespace Nerv.IIP.Iam.Web.Application;

public sealed record IamListQueryOptions(
    int PageIndex,
    int PageSize,
    string? SortBy,
    string? SortOrder,
    string? FilterSearch,
    bool? FilterEnabled,
    string? FilterStatus,
    string? FilterPermission = null)
{
    private const int DefaultPageIndex = 1;
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 200;

    public static IamListQueryOptions Create(
        int? pageIndex,
        int? pageSize,
        string? sortBy,
        string? sortOrder,
        string? filterSearch,
        bool? filterEnabled = null,
        string? filterStatus = null,
        string? filterPermission = null)
    {
        var normalizedPageIndex = pageIndex is > 0 ? pageIndex.Value : DefaultPageIndex;
        var normalizedPageSize = pageSize is > 0 ? Math.Min(pageSize.Value, MaxPageSize) : DefaultPageSize;
        return new IamListQueryOptions(
            normalizedPageIndex,
            normalizedPageSize,
            Normalize(sortBy),
            Normalize(sortOrder),
            Normalize(filterSearch),
            filterEnabled,
            filterStatus,
            Normalize(filterPermission));
    }

    internal (string Field, bool Descending)[] SortRules(params string[] allowedFields)
    {
        var sortBy = SortBy?.ToLowerInvariant();
        if (!Nerv.IIP.Web.ListSort.TryParse(sortBy, SortOrder?.ToLowerInvariant(), allowedFields, out var rules))
            return [];
        return rules.Select(rule => (rule.Field, rule.Descending)).ToArray();
    }

    internal IOrderedEnumerable<T> OrderRows<T>(
        IEnumerable<T> rows, Dictionary<string, Func<T, IComparable?>> keys,
        string defaultField, bool defaultDescending = false)
    {
        var rules = SortRules(keys.Keys.ToArray());
        if (rules.Length == 0) rules = [(defaultField, defaultDescending)];
        var first = rules[0];
        var ordered = first.Descending
            ? rows.OrderByDescending(keys[first.Field], KeyComparer)
            : rows.OrderBy(keys[first.Field], KeyComparer);
        foreach (var (field, descending) in rules.Skip(1))
        {
            ordered = descending
                ? ordered.ThenByDescending(keys[field], KeyComparer)
                : ordered.ThenBy(keys[field], KeyComparer);
        }
        return ordered;
    }

    private static readonly Comparer<IComparable?> KeyComparer = Comparer<IComparable?>.Create((left, right) =>
        left is string a && right is string b
            ? string.CompareOrdinal(a, b)
            : Comparer<IComparable?>.Default.Compare(left, right));

    public int Skip => (PageIndex - 1) * PageSize;

    private static string? Normalize(string? value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }
}

public sealed record PagedListResponse<T>(
    int PageIndex,
    int PageSize,
    int TotalCount,
    IReadOnlyList<T> Items);

public static class IamListPaging
{
    public static PagedListResponse<T> ToPagedResponse<T>(
        this IEnumerable<T> source,
        IamListQueryOptions options)
    {
        var rows = source.ToArray();
        var items = rows
            .Skip(options.Skip)
            .Take(options.PageSize)
            .ToArray();

        return new PagedListResponse<T>(options.PageIndex, options.PageSize, rows.Length, items);
    }
}
