using System.Linq.Expressions;

namespace Nerv.IIP.Web;

/// <summary>Ordered list query criteria. Fields and directions are positional CSV values.</summary>
public readonly record struct ListSort(string Field, bool Descending)
{
    public static bool TryParse(string? sortBy, string? sortOrder, IReadOnlyCollection<string> fields, out ListSort[] rules)
    {
        rules = [];
        if (sortBy is null) return sortOrder is null or "asc" or "desc";
        var keys = sortBy.Split(',', fields.Count + 1);
        var directions = sortOrder?.Split(',', fields.Count + 1);
        if (keys.Length > fields.Count || (directions is not null && directions.Length != keys.Length)) return false;
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var parsed = new ListSort[keys.Length];
        for (var index = 0; index < keys.Length; index++)
        {
            var key = keys[index];
            var direction = directions?[index] ?? "asc";
            if (!fields.Contains(key) || !seen.Add(key) || direction is not ("asc" or "desc")) return false;
            parsed[index] = new(key, direction == "desc");
        }
        rules = parsed;
        return true;
    }
}

/// <summary>Maps API field names to strongly typed LINQ keys, preserving provider translation.</summary>
public sealed class ListSortColumns<TEntity>
{
    private delegate IOrderedQueryable<TEntity> ApplyKey(IQueryable<TEntity> source, IOrderedQueryable<TEntity>? prior, bool descending);
    private readonly Dictionary<string, ApplyKey> columns = new(StringComparer.Ordinal);
    public IReadOnlyCollection<string> Fields => columns.Keys;

    public ListSortColumns<TEntity> Add<TKey>(string field, Expression<Func<TEntity, TKey>> key)
    {
        columns.Add(field, (source, prior, descending) =>
        {
            if (prior is null) return descending ? source.OrderByDescending(key) : source.OrderBy(key);
            return descending ? prior.ThenByDescending(key) : prior.ThenBy(key);
        });
        return this;
    }

    public IOrderedQueryable<TEntity>? Apply(IQueryable<TEntity> query, string? sortBy, string? sortOrder)
    {
        if (!TryApply(query, sortBy, sortOrder, out var ordered))
            throw new ArgumentException("Invalid list sorting criteria.", nameof(sortBy));
        return ordered;
    }

    public bool TryApply(IQueryable<TEntity> query, string? sortBy, string? sortOrder, out IOrderedQueryable<TEntity>? ordered)
    {
        ordered = null;
        if (!ListSort.TryParse(sortBy, sortOrder, Fields, out var rules)) return false;
        foreach (var rule in rules)
            ordered = columns[rule.Field](query, ordered, rule.Descending);
        return true;
    }
}
