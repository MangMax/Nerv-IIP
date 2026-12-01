namespace Nerv.IIP.ConnectorHost.Connectors.Abstractions;

public sealed class TelemetryBucket<TMapping>(TMapping mapping, DateTimeOffset bucketStartUtc, DateTimeOffset bucketEndUtc)
{
    private decimal _sum;

    public TMapping Mapping { get; } = mapping;
    public DateTimeOffset BucketStartUtc { get; } = bucketStartUtc;
    public DateTimeOffset BucketEndUtc { get; } = bucketEndUtc;
    public int SampleCount { get; private set; }
    public decimal MinValue { get; private set; }
    public decimal MaxValue { get; private set; }
    public decimal FirstValue { get; private set; }
    public decimal LastValue { get; private set; }
    public decimal AverageValue => SampleCount == 0 ? 0 : _sum / SampleCount;

    public void Add(decimal value)
    {
        if (SampleCount == 0)
        {
            MinValue = value;
            MaxValue = value;
            FirstValue = value;
        }
        else
        {
            MinValue = Math.Min(MinValue, value);
            MaxValue = Math.Max(MaxValue, value);
        }

        LastValue = value;
        _sum += value;
        SampleCount++;
    }
}
