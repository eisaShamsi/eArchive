# eArchive release notes

[العربية](releases.ar.md) · [About](https://earchive.ae/#about) · [Settings](https://earchive.ae/#settings)

## 1.1.0 · 27 December 2026

### Preview and highlight sources

Open the [Khor al Madfaq results](https://earchive.ae/research.html#q=خور%20المدفق). Find file `IOR/R/15/4/3`, expand its other matches and select image 138. The spelling **Khaur al Madfaq** appears twice on folio 69r. Move between occurrences, or fit the page and draw a rectangle to search one paragraph or column. You can also specify a range of images or enter another query within the volume.

![Khaur al Madfaq on folio 69r](images/positions-1.1.png)

Image from [British Library, India Office Records via Qatar Digital Library](https://www.qdl.qa/en/archive/81055/vdc_100025675356.0x00008b), under the [Open Government Licence v2.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/).

Automatic previews are enabled by default. Turn them off in Settings under **فتح نتائج البحث**. Manual highlighting remains available. Use the original link below the viewer or download a file offered by its provider. If a PDF opens in the browser, save it from the viewer toolbar. Some materials offer only an excerpt or word ordinals. Verify OCR matches against the source before quoting.

### Recent searches

Click the home or research search field to repeat a query or type to filter. Results may change on a new search. This browser stores up to 40 distinct titles. You can remove one, clear them all or pause logging. Pausing retains previous entries. Opening a shared query link does not add it automatically.

![Illustrative recent searches on mobile](images/recent-1.1.png)

### Identifying a build

About shows the release number, build ID and UTC time. The release number tracks incompatible changes, compatible features and fixes, respectively. The build ID uses the first ten digits of the Git revision when available. The timestamp distinguishes rebuilds. Compare with [deployed build information](https://earchive.ae/version.json). Include the separate sample revision shown under **كيف يعمل البحث؟** when reporting a search result.

### Index coverage at release

The sample covers 100,000 images from 910 items across six categories. Across those volumes 145,303 images had usable coordinates for 57,046,839 token occurrences. The 27 April 2019 issue of Pyongyang Times was realigned to the original image boundaries. Positions do not count as new records. See [ongoing coverage](https://earchive.ae/#indexing).

To rebuild the pilot position manifest from a published layout-index checkout, run `python3 pilot_layout_coverage.py /path/to/layout-index/positions.json` after building the sample. Use `LAYOUT=/path/to/layout-index node check-page-layout.mjs` to check the 32 reference pages.
