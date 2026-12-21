"""Legacy climate counter generator -- retired.

This script used to print its own hard-coded climate counter inputs (a
remaining carbon budget and a warming anchor/rate). Those inputs were
unverified legacy illustrations, and keeping a second copy here created a
second, conflicting source of truth. The script must not be used to
regenerate or update counter numbers.

The single source of truth is modules/climate_data.js
(ClimateData.DATA_RECORD). The versioned record, sources, dates, assumptions,
uncertainty and rounding are documented in docs/CLIMATE_ESTIMATES.md.

To change a climate estimate:
1. Update (or replace) the versioned record in modules/climate_data.js.
2. Record the source, date, scenario, uncertainty and assumptions in
   docs/CLIMATE_ESTIMATES.md.
3. Run: node --test tests/climate.test.js
"""

import sys


def main():
    print(
        "This legacy climate counter generator is retired. Climate values are "
        "owned by modules/climate_data.js (ClimateData.DATA_RECORD); see "
        "docs/CLIMATE_ESTIMATES.md. No counters were generated.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
