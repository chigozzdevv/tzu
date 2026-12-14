# Checking forecast accuracy

Run `npm run forecast:check -- path/to/days.csv` on a trusted machine. The file remains local. Use the header `date,count` and one row per day with a local ISO date and a nonnegative integer. Include verified zero days, exclude partial months and supply at least eight consecutive full months from one consistent service scope. Add `--detail` to see individual predictions and withholding reasons. Keep private files outside source control.

The first six months train the model. The seventh stands in for the month still in progress. The eighth is the first unseen target. Each later test advances one month and uses at most 24 prior closed months. Both Tzu and the comparison use data through the same cutoff. WAPE is the sum of absolute misses divided by total observed requests on the months where Tzu issued a forecast. A zero denominator produces no score. The comparison repeats the last closed month's total.

## Public help desk check, 14 December 2026

[Mirko Polato, Help desk log of an Italian company, 4TU](https://doi.org/10.4121/uuid:0c60edf1-6f83-4e75-9367-4c63b3e9d5bb) contains 21,348 events for 4,580 cases. The first recorded event per case approximates arrival. The export does not establish the real creation time for every case. The test uses the dates as recorded, discards the boundary months and assumes no first events means zero recorded arrivals on interior dates. This leaves 4,502 cases from February 2010 through October 2013.

```sh
mkdir -p .tzu/evaluation
curl --fail --location 'https://data.4tu.nl/file/94ee26c8-78f6-4387-b32b-f028f2103a2c/697ff9af-fca0-4363-bd84-e81735d27e9f' --output .tzu/evaluation/finale.csv
npm run forecast:check -- .tzu/evaluation/finale.csv --detail
```

The command recognizes this exact file by its SHA-256 digest. Other inputs require normalized daily counts.

| Model | Issued out of 38 | Withheld | WAPE | Repeat last month on same dates | Inside range |
| --- | ---: | ---: | ---: | ---: | ---: |
| workload-2 | 20 | 18 | 31.55% | 28.85% | 7 of 20 |
| workload-3 | 7 | 31 | 17.59% | 8.49% | 6 of 7 |

The revised checks withheld 13 more forecasts. The lower error reflects the different set of months. Simple repetition still won on the dates where Tzu issued a forecast. Recent errors inform the range, with no guaranteed coverage. This dataset informed the changes and cannot serve as independent validation. Repeat the check on a separate business history before relying on staffing estimates. Arrival counts cannot validate handling time, extra hours or cost. Those require independently observed effort and approved expense records.
