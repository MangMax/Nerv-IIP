using System.Linq.Expressions;
using Nerv.IIP.Web;
using Nerv.IIP.Business.Wms.Web.Application.Errors;

namespace Nerv.IIP.Business.Wms.Web.Application.Queries;

internal static class WmsLedgerOrdering
{
    public static IOrderedQueryable<T> SortLedger<T, TDate, TStatus>(
        this IQueryable<T> query, string? sortBy, string? sortOrder,
        string numberKey, Expression<Func<T, string>> number,
        string dateKey, Expression<Func<T, TDate>> date, Expression<Func<T, TStatus>> status)
    {
        var columns = new ListSortColumns<T>()
            .Add(numberKey, number)
            .Add(dateKey, date)
            .Add("status", status);
        try
        {
            var ordered = columns.Apply(query, sortBy, sortOrder) ?? query.OrderByDescending(date);
            return ordered.ThenByDescending(number);
        }
        catch (ArgumentException error) when (error.ParamName == nameof(sortBy))
        {
            throw new WmsUnprocessableException("Invalid warehouse ledger sort criteria", "invalid-sort");
        }
    }
}
