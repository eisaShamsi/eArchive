# eArchive | أرشيف عيسى

[العربية](README.md) · [Open eArchive](https://earchive.ae/) · [Archive directory](https://earchive.ae/#archives) · [Indexing status](https://earchive.ae/#indexing) · [Settings](https://earchive.ae/#settings)

[![The Arabic search interface of eArchive](docs/images/cover.jpg)](https://earchive.ae/)

Developed in the United Arab Emirates, eArchive brings together books, manuscripts, historical records, newspapers, magazines, maps, photographs, audio and video in a search interface available in five languages. Researchers and readers can follow a result to its original source whenever a link is available.

You can trace a city through a government record, a historical map and a newspaper story even when the sources spell its name differently. Review the alternative names the app finds across languages, edit them, then filter by date, country, archive or material type. You can also search the text of indexed pages where available.

Explore community news, bookmark items, save searches to run again later and compare prices for different editions of a book. The indexing status page distinguishes catalogue records from files with searchable text.

## Version 1.29.4 · Recovering a bibliography link in Word

If Word loses a single bibliography bookmark on save, place the cursor in its first entry and choose the relink action. The add-in checks every entry against the saved text before restoring the bookmark. The document text stays intact.

## Version 1.29.3 · Multilingual bibliographies in Word

Arabic inline citations now follow the surrounding Arabic sentence in Word for the web. When Word reports different paragraph separators, the add-in checks the text of each entry within the bibliography before linking or updating it. A manual edit still stops the update.

## Version 1.29.2 · Writing direction in Word

Arabic and English references and footnotes follow their own reading directions. The [Word add-in](docs/word.en.md) aligns inline citations with the surrounding prose and isolates links and identifiers in Arabic text. Exported Word files preserve paragraph direction on creation and refresh.

## Version 1.29.1 · In-place Word updates and result summaries

In the [Word task pane](docs/word.en.md), choose **Insert linked** for an in-text citation, native footnote or bibliography. Reload your revised project, preview differences and use **Locate in Word** to inspect the context before applying changes to the open document. Each occurrence can have its own locator. This workflow requires WordApi 1.6 or later.

Result cards identify the source of their overview. Where available, eArchive uses an abstract, source description or passage. Where evidence is sparse, a labelled catalogue description draws on recorded subjects and metadata. Open details to inspect the original text or choose **Find a summary by identifier** on eligible records. This sends a DOI, ISBN or PMID to reference catalogues. Derived descriptions stay out of cross-check evidence.

## Version 1.28.0 · Correct a citation locator after export

If you find a quotation on page 45, load your project and preview the linked Word file. Expand **Edit citation locators**, select the reference in document order and correct its page number or range. You can also cite a chapter, section, volume or paragraph. Preview again to check the citation and footnote before saving a copy. This works with linked exports from version 1.27.0 onward.

In compatible Word task panes, choose **Open Word document** to read a local snapshot when you request a preview. The add-in checks the document again before creating a copy. If the manuscript changed, review it again. Choose **Open copy in Word** and save the new document under a new name, or download a copy in the browser.

[Illustrated walkthrough](docs/guide.en.md#part30) · [Add-in compatibility and setup](docs/word.en.md)

## Version 1.27.0 · Review and update linked citations in a Word document

When you find a missing publication date or a journal asks for a different citation style, you can update a copy in your browser. Select **Updatable Word file** when exporting up to 200 references. A regular Word download remains the default.

Open **Update a Word file**, load your current project and select the linked DOCX (up to 20 MiB). Choose a style, compare the current and proposed text, then download a new copy. eArchive matches references even when the project order changes and keeps your citation locators. Word numbers the Chicago 18 footnotes.

Files are processed locally. A missing or ambiguous reference or a manual text edit inside a managed field stops the update. Keep the original and your project. Only files exported with the new option support updates. Pasted text and direct insertions from the Word task pane remain manually editable.

[Illustrated Word instructions](docs/word.en.md) · [User guide](docs/guide.en.md)

## Version 1.26.0 · From a reading list to a document

Open **Research library** and select a project and optionally a folder.

- **Import references in bulk** accepts one DOI, ISBN or PMID per line, pasted or read from a single-column UTF-8 TXT or CSV file up to 1 MiB. Select the entries to look up. External catalogue requests send individual identifiers, up to 50 per batch of lookups.
- Choose a text-based PDF up to 50 MiB to scan its **bibliography** for up to 1,000 entries. The app looks for section headings throughout the file. Specify a PDF page range if needed. Check entry boundaries and proposed metadata, especially for multi-column layouts. Entries without identifiers retain the printed text for review.
- **PDF attachments** store a local copy when requested. Open an attachment, select text, choose a highlight color and add a comment. Return to a highlighted passage, copy a quote or search comments in the project. Verify quotes against the original page when PDF text encoding is unreliable.
- **Review duplicates** suggests matching pairs within the project. Choose a primary record and preview the result. Confirm to fill missing data and combine notes, tags, folder memberships and attachments. Back up first.
- Install the [Microsoft Word add-in](docs/word.en.md) in a compatible Word environment to insert an in-text citation, native footnote or bibliography at the cursor. Browser preview and Word document export are also available.

**Backups** include project data, annotations, highlight positions and file fingerprints in JSON. Store your original PDFs separately and reattach the same files after restoring the library. Browser storage is local. Citation exports omit private notes.

With the development server running, use `APP_URL=http://127.0.0.1:3000 npm run test:projects` and `APP_URL=http://127.0.0.1:3000 npm run test:annotations`.

## Version 1.25.0 · Import references

In **Research library**, create or select a project and optionally open a folder. Review the work type, title, authors and publication details before saving a reference. It is then available for citations, footnotes and bibliographies.

- **Add by ID** accepts one DOI, ISBN or PMID at a time, including DOI and PubMed links and Arabic digits. Try `9789948168515`, `10.1038/nature12373` or `PMID: 31452104`. The app checks ISBN digits and requires a matching identifier in the catalogue response.
- Book lookups check eArchive, Open Library and Google Books. DOI lookups use Crossref and DataCite. PMID lookups use Europe PMC and PubMed. External results depend on connectivity, coverage and rate limits.
- **Import PDF** reads embedded metadata and opening text from the first two pages of a local file up to 50 MiB. When a bibliography heading is detected in the last eight pages, you can look up and save cited works separately using up to 40 explicit identifiers. Check the suggested details, especially if several identifiers appear. Image-only scans require manual entry or prior OCR.
- The PDF stays on your device. External lookups send the selected ID. The library stores reference data and a local fingerprint to detect repeat imports. Use a JSON project backup to transfer notes and records without an identifier or link. RIS omits the file fingerprint.

See the [illustrated user guide](docs/guide.en.md#part19). To test imports against a running local app, run `APP_URL=http://127.0.0.1:3000 npm run test:imports`.

## Version 1.24.0 · Academic citations

Create or open a project in **Research library**. Open the desired folder, choose **Import RIS**, review the entries and click **Import selected**. Repeated imports preserve existing notes and tags. Duplicate checks cover the entire project and distinguish recorded editions and scan locations.

The browser reads UTF-8 RIS files locally, up to 2 MiB and 1,000 entries per file. Each entry needs a title and a valid DOI, ISBN or HTTPS link. Import skips personal notes, attachments and tags. Use the library's JSON backup for complete projects with folders and personal annotations.

Choose **Cite** on a book, an academic reference or a full-text match. To cite a set of sources, filter a project in the Research library and select **Cite references**. Formatting runs locally in the browser without an account or separate application.

1. Choose APA 7, MLA 9, Chicago 18 author–date, Harvard, IEEE or Vancouver for in-text citations and the bibliography.
2. Select a source and optionally enter a page or range, chapter, section, volume or paragraph. Scan numbers and archival folios remain separate from printed pages. Manual locators apply to the current dialog.
3. Copy an in-text citation, a footnote or the full bibliography, or download the current output as text. Standalone footnotes follow Chicago 18. Vancouver uses a number in the text and the pinpoint remains in the note.
4. Download **Word** for a document with in-text citations, editable native footnotes and a bibliography. **CSL-JSON** preserves source metadata and locators without personal project notes or tags.

Several leaves of an identified archival file can share one bibliography entry while retaining individual scan links in their notes. Check the original names, dates and folios before publication and follow your institution’s style requirements. See [CSL sources and licenses](csl/README.md).

To run the citation checks against a local production preview, start the built site on port 4592 and run `npm run test:citations`. Set `APP_URL` to use another port.

## Version 1.23.0 · Research library

Open a result and choose **Save to project**. Select an existing project or create one. You can also open **Research library** and add a reference **From bookmarks**. Supported sources include books, documents, full-text page matches, course readings, journals and research linked to academic institutions.

- Organize references in nested folders. Add tags, a note and a priority. The same reference can appear in multiple folders or projects. Each project keeps separate notes. Saving it to the same project again opens its metadata for editing.
- Search titles, alternative names, authors, tags and notes. A folder includes references in its subfolders. Deleting a folder keeps the references in the project.
- Use the RIS export to download all references matching the current filters without personal notes. In Zotero desktop, choose **File → Import** and select the RIS file. No account connection is required.
- Projects are stored in this browser on this device, separately from bookmarks. Download a JSON backup before clearing site data or changing devices. It contains all projects, notes, reference metadata and links. It does not include the source files. Keep it private. Restoring a backup adds separate projects and preserves the existing ones.

Controls are available in Arabic, English, French, Spanish and Simplified Chinese. Original titles and notes stay in their own languages. Where available, saved summaries follow the selected interface language.

## Version 1.22.0

![Archive highlights and the UAE books button](docs/images/emirati-books.en.png)

Choose **UAE books** on the home page to explore 26 books with covers and summaries. The collection includes 20 books by Sheikh Dr Sultan bin Muhammad Al Qasimi, such as [My Early Life](https://alqasimipublications.com/books/view/68), and six by Sheikh Mohammed bin Rashid Al Maktoum, including *My Story* and *My Vision*. Search by author in Arabic or English, or by ISBN such as `9789948168515`. Each card links to the publisher or author. Available prices were recorded from the publisher on 29 December 2026 and may change.

**Archive highlights** opens with *My Early Life* and *My Vision*, followed by *The Days* by Taha Hussein from Egypt, *Hard Times* by Charles Dickens from Britain and *A Confession* by Leo Tolstoy from Russia. Choose **World books** to read or download the three Arabic editions from Hindawi.

Open a featured title or any UAE book and choose **Download citation (RIS)**. In Zotero choose **File → Import → A file**. Each reference keeps the original title and author and includes the translator, publisher, edition year and ISBN where recorded. Check the edition you consulted before citing a page. The publisher and year for *My Vision* are left blank because the [author’s catalogue](https://sheikhmohammed.ae/ar/books-by-sheikh-mohammed/687a26d8-43be-4bc5-917e-ebc5a3c62bb9) does not identify the specific edition.

### From an institution to a reference

The directory contains 32,177 records across 223 countries and territories. Public reading lists and publications currently cover a subset of those institutions.

- [Readings and publications](https://earchive.ae/#academic?tab=works) groups 264 reading entries from 71 courses and 192 institutional publications into 431 distinct titles from 48 institutions across 40 countries. A title can appear on several syllabi. Follow the reading list to check the assigned chapter and term. Of the 264 entries, 32 are required, 21 recommended, 14 additional and 197 listed without a stated status.
- Each title has a stored brief in Arabic, English, French, Spanish and Simplified Chinese. The original title remains visible when you change languages. For 100 course entries the brief is labelled as a description of the reading’s scope based on the title and course information.
- [Academic journals](https://earchive.ae/#academic?tab=journals) covers 23,831 open-access journals in 142 countries and territories. Try “mathematics journals” or [2812-5509](https://earchive.ae/#academic?tab=journals&q=2812-5509). Each profile describes the fields covered, manuscript languages and review process where available. These totals count journal titles. Indexing individual articles and their full text is separate.
- The index links 5,237 journals to 1,627 educational institutions across 116 countries and territories. A link requires the complete normalized publisher name to match exactly one active institution in the same country. A course assignment requires separate syllabus evidence.

The journal index adapts the [DOAJ export](https://doaj.org/docs/journal-csv/) dated 28 November 2026 under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). We selected fields, standardized country and language codes, added [ROR](https://github.com/ror-community/ror-data) links and prepared multilingual profiles. After updating the institutional directory, install `iso-codes` and run `python3 index_journals.py` to rebuild the index. Optionally pass a saved CSV file as an argument. Set `APP_URL` to the local server and run `node check-academic-expansion.mjs`.

## Version 1.21.0

Available summaries follow your choice of Arabic, English, French, Spanish or Simplified Chinese. Original titles and cross-check evidence stay in the source language. Try switching languages in the [national strategic planning reading list](https://earchive.ae/research.html#q=national%20strategic%20planning).

Built-in translations take priority, followed by locally available browser models. When needed, eArchive sends the public summary text from selected catalogues to Google Translate. You can turn this off under **Settings → Opening search results → Translate public summaries online**. Machine translations are labelled and can be compared with the original. If a model is unavailable or the service fails, you can open the original and retry.

[![A book assigned in two MIT courses](docs/images/academic.en.png)](https://earchive.ae/#academic?tab=works&q=9780262550420)

Open the [Academic archive](https://earchive.ae/#academic) from the main menu. Search by name or acronym and filter by country, source type or sector, including [defence](https://earchive.ae/#academic?sector=defense), [military studies](https://earchive.ae/#academic?sector=military), [security and policing](https://earchive.ae/#academic?sector=security) and [economics](https://earchive.ae/#academic?sector=economics). One institution can appear in several sectors.

- The directory contains 32,170 records across 223 countries and regions. It combines 32,143 active and inactive education records from [ROR](https://github.com/ror-community/ror-data) under CC0 with 78 selected links, 51 joined by verified ROR identifiers. Research units can overlap with their parent institutions. “Inferred from name” indicates tentative sector suggestions. Many records have no identified sector.
- Open **Affiliated research** on a record with a ROR identifier to find works by affiliated authors via OpenAlex. This sends the institution ID when opened and any topic you submit in that form. Service limits can apply. Teaching use requires separate course evidence.
- [Readings and publications](https://earchive.ae/#academic?tab=works) includes a sample of 182 reading entries in 42 courses at MIT, Yale, LSE and the Australian National University, plus 167 institutional publications including [UAE National Defence College magazine issues](https://earchive.ae/#academic?tab=works&org=ndc-ae). Search [9780262550420](https://earchive.ae/#academic?tab=works&q=9780262550420) to compare assignments in two courses. Reading status applies to that course and term and may cover only a chapter. Exact title and author matches appear together with each edition and locator preserved.
- Choose [With summary](https://earchive.ae/#academic?tab=works&access=brief) to find 86 titles with editorial summaries stored in all five interface languages. The search covers all five versions. Each book summary is separate from the specific course assignment. Where it differs from the reading list or publication link, **Summary source** points to a publisher description, working paper or table of contents.
- Search for [deepfakes](https://earchive.ae/#academic?tab=works&q=deepfakes). The term appears in the summary of issue 12 of the UAE National Defence College magazine (2025). Open either language edition or use **Summary source** to reach the English table of contents. [With direct PDF](https://earchive.ae/#academic?tab=works&access=pdf) lists all 13 issues from 2014 to 2026 as well as a Ghanaian publication on media and maritime security.
- [University archives](https://earchive.ae/#academic?tab=archives) lists 113 links from the Wikidata archive directory. Access restrictions may apply. Record and link counts do not measure full-text coverage or reliability.

[![Finding a topic in a summary and opening the magazine in either language](docs/images/academic-brief.en.png)](https://earchive.ae/#academic?tab=works&q=deepfakes)

Rebuild the pinned directory with `python3 index_academic.py` or pass the release ZIP as an argument. Run `node check-academic.mjs`, `node check-academic-ui.mjs`, and `node check-summary-language.mjs` with `APP_URL` set to the local server.

## Version 1.20.0

- Try [What is the relationship between Sultan bin Salim and Ras al Khaimah?](https://earchive.ae/research.html#q=What%20is%20the%20relationship%20between%20Sultan%20bin%20Salim%20and%20Ras%20al%20Khaimah%3F) and open **Cross-check → Historical context of the relationship**. Among 31 candidate pages in the sample and Gulf supplement, one excerpt identifies him as ruler. [Page 77](https://www.qdl.qa/en/archive/81055/vdc_100023807432.0x00004e) describes a 1937 boundary claim in a file dated around 1953. Establishing when his rule began requires separate evidence.
- Try [When did King Faisal visit Dubai?](https://earchive.ae/search.html?check=1&q=When%20did%20King%20Faisal%20visit%20Dubai%3F). The title of FO 371/185570 mentions a visit. The catalogue dates the file to 1966. Consult the original for the date of the visit.
- Filter by **Dated passages** or **Text excerpts**. Follow each link to the source and page when available. The downloaded comparison includes all matches regardless of the display filter. Check personal identities and source independence before drawing conclusions.

The indexing worker can start the next download while processing OCR and word positions within the existing rate and byte limits. Transient publication failures allow up to two retries of the same index commit.

## Version 1.19.0

- Search for [Khor al Odaid](https://earchive.ae/research.html#q=Khor%20al%20Odaid) or [خور العديد](https://earchive.ae/research.html#q=خور%20العديد). Both searches locate the same 62 pages across eight volumes and files in the page sample and Gulf supplement. Put the phrase in quotes, such as `"Khor al Odaid"`, to turn off name expansion.
- Try [Qawasim family tree](https://earchive.ae/search.html?scope=genealogy&q=Qawasim%20family%20tree&check=1) and expand the cross-check to the page index. The search includes headings such as القواسم and Qāsimi Family. The local catalogue now recognises alternative headings for eleven Gulf families and tribes. Verify any claim of kinship against the original document.
- In the [archive directory](https://earchive.ae/#archives), try Bombay, Mumbai or मुंबई. Direct matches appear first. You can see which alternative names added results and where the names came from. The filter recognises country names in all five interface languages.

The local name index now covers 137,073 places, including 82,427 newly listed geographic features. Coverage varies by region. [Indexing status](https://earchive.ae/#indexing) counts archival records and searchable pages separately.

## Version 1.18.1

Try [Khor al Odaid](https://earchive.ae/research.html#q=Khor%20al%20Odaid) and expand the cross-check list. Three volumes of the Gazetteer carry Lorimer’s name. They retain separate citations and share one author credit when marked as supporting. An index match locates a page for inspection. Read the original image to verify the wording.

On 28 December 2026, all 910 identifiers in the page-search sample matched Internet Archive catalogue records. Of these volumes, 708 have a named creator or publisher and span 86,473 of the sample’s 100,000 pages. Attribution applies to the volume. Individual articles may have different authors. The citation and RIS export include available credits. The bundled snapshot avoids sending a researcher’s query to look up credits. Run `python3 pilot_credits.py` to refresh the snapshot after updating the sample.

## Version 1.18.0

Open **Cross-check** in any search category, saved items or page search. Enter a name or phrase when browsing without a query. You can extend the comparison to the available page index.

- Inspect which names an authority record links. Enter verified forms such as `دبي | Dubai` to compare accounts across languages. Separate the names if they describe different subjects. Download your report first, as changing the links clears your review decisions.
- Review excerpts from distinct channels and potential origins when an author or publisher is available. The score groups references with a shared author, or a shared publisher when the author is missing. It also checks for common citations and long passages with small transcription differences. Try [Khor Madfaq](https://earchive.ae/research.html#q=خور%20المدفق) and check the quotations and page numbers before treating a repeated distance as independent corroboration.
- Compare years of birth, death, founding, opening, publication and closure in explicit sentences in Arabic, English, French, Spanish, Chinese, German, Portuguese and Turkish. The first seven languages also support population comparisons for the same place, year and calendar. Follow the original quotations to the sources.

Conflicting values pause the scores pending review. Coverage describes the diversity of available evidence. Support reflects the researcher's judgments after grouping related sources. Text and attribution can be incomplete, and agreement alone cannot establish accuracy.

## Version 1.17.1

Choose Books to browse used books with an empty search box. Narrow the list by seller or book condition.

## Version 1.17.0

Open [Khor Madfaq](https://earchive.ae/research.html#q=خور%20المدفق), expand **Cross-check**, then select **Compare accounts and source origins**. Each quotation links to its page. Four references report a distance of 14 miles from Ras al Khaimah. Their overlapping passages count as one origin toward reviewed support. The downloadable report includes these passages and a timeline of the records, even when the displayed list is filtered.

- The app looks for long matching passages, explicit citations to references in the results and folios from the same file. A related group can include indirect links. Check the originals to establish independence or the direction of copying. **Oldest first** uses record dates, which may span years.
- The app compares birth, death, founding and opening years in clear single-year sentences in Arabic, English, French, Spanish and Chinese. It separates Hijri and Gregorian dates. Distance comparisons in Arabic and English require matching landmarks, directions and units. Conflicting values pause scoring. Inspect the originals before rating each reference. An inconclusive reference stays in the report and is excluded from the active comparison of values.
- Try [Al Bu Shamis](https://earchive.ae/research.html#q=آل%20بوشامس) to inspect Arabic lineage statements on different pages of the same file. Repeated names do not establish descent. Extraction depends on available excerpts and can miss variant wording or OCR errors. The score measures the support reviewed by the researcher. It cannot establish factual accuracy.

## Version 1.16.0

Try [comparing the Qawasim charts](https://earchive.ae/search.html?scope=genealogy&q=مشجرة%20القواسم&check=1). Choose **Include the page index** to look beyond the current filters in the comparison panel. This searches locally available page indexes for enabled Internet Archive, Qatar Digital Library and Arabian Gulf Digital Archive sources. Page hits may refer to scattered words. Open the original scan to check their order. Use the excerpts filter to focus on actual text.

- **Evidence coverage** gives one point per provider up to four and one point for a matching excerpt. Multiple providers may draw on the same original.
- **Strength of support after review** counts only the references you marked as supporting. It gives one point per supporting provider up to three, one for a supporting excerpt and one for at least three supporting references from at least two providers. Unreviewed and inconclusive records cannot raise this score.
- A dispute, conflicting years for the same identifier or an unresolved language alert pauses both scores. The app checks nearby text for negation, questions and uncertainty in five languages. It may miss distant qualifiers or flag unrelated wording. The researcher determines factual accuracy and source independence.

In [full-text search](https://earchive.ae/research.html#q=خور%20المدفق) you can switch between topics in a multi-topic search. Choose **Download comparison report** before closing the page to keep a printable HTML copy of all available evidence, links, alerts and review decisions, even if the current view only shows excerpts. The file may include your query and personal assessments.

## Version 1.15.0

Open **Cross-check** above the results in any category or in full-text search. Compare a phrase across loaded records, or look up a title in other catalogues. Review each original before marking it as supporting, disputing or inconclusive. Assessments last only for the current comparison.

The evidence score awards one point per provider up to four and one point for a matching excerpt. Record identifiers, canonical links and text similarity help group duplicates. Different repositories may share one underlying source. The score measures available evidence and cannot establish the truth of a claim. A dispute or a year mismatch for the same identifier suspends the score.

### Genealogy and population records

Try [Qawasim family charts](https://earchive.ae/search.html?scope=genealogy&q=مشجرة%20القواسم) and enter Sharjah in the place field. Choose a record type or require a matching phrase. Search [Al Bu Shamis](https://earchive.ae/search.html?scope=genealogy&q=Al%20Bu%20Shamis) to inspect name occurrences. Verify relationships against the original documents.

The selection includes 118 Internet Archive titles, 39 Qatar Digital Library entries, 28 Arabian Gulf Digital Archive records and 10 British Library records. Of these, 65 are charts or files containing genealogical tables. Records can overlap existing indexes and do not increase daily acquisition counts. Descriptions include catalogue metadata and editorial search terms. Scan and full-text availability varies by source.

## Version 1.13.0

Choose **Interface language** in the header of either search page or under **Settings → Appearance**. Arabic is the default. English, French, Spanish and Simplified Chinese are also available. The layout direction follows your choice, which is saved in your browser when local storage is available.

The **أرشيف عيسى** wordmark, gold quill and **eArchive** subtitle stay together in every interface language.

The **Material language** filter is independent. You can use the French interface to search Arabic publications. Your query, source titles and document text keep their original language.

## Version 1.12.0

Open a result and expand **Highlight options** (خيارات التأشير) in the source preview or volume reader. A question such as “Where did the Al Bu Shamis tribe live?” stays intact above the result. The reader marks the corresponding name inside the source, including line-wrapped forms such as “Āl Bū Shāmis”. Select a single name variant or search within the source, then reset to the original terms.

- **Automatic** recognizes common Arabic prefixes, including «والبحرين» for «البحرين». On scans with coordinates, if the words occur separately without a continuous phrase, the reader can show the individual words with dashed outlines.
- **Contiguous phrase** requires adjacent words in order and accounts for diacritics. **Any word** lets you explore individual tokens. Separate hits do not establish that the entire phrase occurs.
- Change the color or show only the current hit. The browser saves the color locally. Step between hits or jump by number in text and volume readers. Focus the volume image and press `Enter` for the next hit or `Shift + Enter` for the previous one.
- Restrict a volume search to a range of images or draw a region on the page. **Copy position reference** includes the title, image number, folio when available, search label and source URL. Hit numbering is specific to the current search. Image numbers may differ from printed page numbers.

Available controls depend on accessible text or coordinates aligned with the scan. If the PDF reader finds no match in a batch of 20 pages, press the navigation button again to continue. OCR may be inaccurate. Check the original before citing it. The source link remains available when a position cannot be verified.

## Version 1.11.0

The engine identifies both subjects in questions such as “What impact did climate change have on agriculture?” It pairs labels in the same language and protects conjunctions inside quoted titles. The catalogue and [page search](https://earchive.ae/research.html) share 536 distinct labels for 60 research concepts across ten languages.

Results can show the context words found in a title, excerpt, summary or indexed scan. In page search, matching pages within the selected scope help rank additional suggestions. Suggestions remain separate from lexical matches. Check the original for phrase order and for evidence of a relationship. See [methods and evaluation](docs/semantic-search.md).

## Version 1.10.0

Fourteen additional Internet Archive collections include ten newspaper collections and material from South Africa, Nepal and the John Carter Brown Library. Try [Montevideo in El Siglo in 1867](https://earchive.ae/search.html?scope=newspaper&language=spa&archives=diarioelsiglomontevideo&from=1867&to=1867&q=Montevideo) or [الإمارات in Al-Gomhuria in 1983](https://earchive.ae/search.html?scope=newspaper&language=ara&archives=al-gomhuria-user-uploads&from=1983&to=1983&q=الإمارات). Open a numbered image result to check the match against the scan.

Page search reuses index files across alternative spellings. When OCR separates Chinese or Japanese characters on newly indexed pages, the index also records runs of two to four adjacent characters along a single horizontal or vertical line. Check the scan to confirm the reading.

The indexers process new collections in stages. The daily count credits each identifier once at its first appearance after the opening balance. [Indexing status](https://earchive.ae/#indexing) tracks searchable materials and images with word positions separately.

## Version 1.9.0

Search page text in the Books scope and filter by publication date and language. Try [Trucial Oman in English books from 1900](https://earchive.ae/search.html?scope=book&language=eng&archives=library_of_congress&from=1900&to=1900&q=trucial%20oman). The language describes the edition. Individual pages can be multilingual. Editions with unknown language remain available under All languages.

The parser understands more Arabic and English literature requests and questions. When a result matches a historical spelling such as “Maskat” for “Muscat”, the viewer looks for that form on the scanned page using available word coordinates.

The [language snapshot](scan-languages.json) joins legacy scan IDs to the pinned catalogues and reviewed pilot data, then fills gaps with public Internet Archive language declarations for exact identifiers. Each language lists space-separated item IDs. New batches store a parallel language array in posting order. Filtering preserves volume offsets and skips irrelevant batches before downloading postings.

When position recovery finishes early, new scans can use its unused item and byte allowances. Together the two streams can attempt up to 816 items per regular international cycle under the shared pacing and existing time and transfer limits. The separate daily count includes first appearances after the opening balance.

## Version 1.8.0

In the main search, use the retry button to repeat failed requests while keeping results and each catalogue’s position. A countdown appears when all failed requests are subject to a waiting period. Expiry enables the button without sending a request. See the source status panel for details. To recheck catalogues that returned partial results, use the full refresh button.

DataCite searches apply publication years before pagination. When the word position backfill nears its download limit, it prioritises shorter scans and keeps deferred items eligible for later runs.

## Version 1.7.1

For language and publication year filters, the search skips parts of the bundled international and Gutenberg catalogues that cannot contain matching records, then checks individual entries. Open the search scope and source status panel to see which providers timed out or reported a rate limit.

## Version 1.7.0

Try “List English books and references on renewable energy published between 2000 and 2020”. Both search pages recognise publication language and year ranges in Arabic and English. You can change the filters. A year in a subject such as “books about the 1967 war” stays in the topic.

When a search includes page images or duplicate records, use the works-only filter to isolate citable sources. The catalogue exports the loaded, filtered bibliography as a Zotero-compatible RIS file. Entries sharing a DOI or source URL are grouped. Different editions can remain separate. On the experimental page, the reading list and each page citation have separate exports.

Volume-level language metadata covers 842 of 910 items, accounting for 95,493 of the 100,000 sampled images. A volume may contain pages in another language. Choosing all languages includes items with missing or conflicting metadata. This enrichment adds no new acquisition records.

## Version 1.6.4

Both catalogue and page searches separate requests for books and references from the topic, keeping the original question above the results. National strategic planning has multilingual search labels and a selected reading list with publisher links. The page search counts matching pages independently of these recommendations.

## Version 1.6.3

For items with several issues, the indexer preserves the exact filename supplied by the archive, including leading spaces. After a temporary thumbnail server error, it can check the reader’s first page once within the original timeout. If it cannot identify the issue, highlighting remains pending.

## Version 1.6.2

Interrupted OCR downloads discard partial bytes before retrying. Large scans have more time to begin streaming within the same total transfer time and file size limits.

## Version 1.6.1

When an Internet Archive item contains several issues, the indexer checks the default reader’s filename and matches its image count to the OCR page count. It records the issue name and OCR digest for later position recovery. Coverage refers to that issue alone. Transient transfer failures become eligible again after six hours. A batch deadline leaves unfinished items eligible for the next run.

## Version 1.6.0

The [indexing dashboard](https://earchive.ae/#indexing) compares distinct Internet Archive scans with page-search postings against editions with saved word positions. An edition counts once when at least one image has valid positions. Some images may be blank or lack usable OCR. The daily catalogue counter counts first publications separately, excluding the opening balance.

Resumable library cursors track each collection and row block. New page indexing and recovery of missing word positions run concurrently with a shared request rate. A regular international cycle can attempt up to 432 new items and 384 earlier items. Actual throughput depends on file sizes, latency and public access. When DjVu XML is absent, public hOCR or chOCR can supply both text and positions after edition, scan count and page order checks.

## Version 1.5.0

The [indexing dashboard](https://earchive.ae/#indexing) counts source identifiers first published in the trailing 24 hours. It excludes the opening balance through 25 December 2026 at 16:19:56 UTC. The scheduler anticipates expiring batches and increases the collection budget as needed. Sustaining one million additions per day depends on new identifiers and source availability. Different providers may assign distinct identifiers to the same work.

Full text and coordinates have a separate pipeline. One pass over public DjVu XML produces page postings and available word positions. A regular international cycle can attempt up to 288 new items plus 96 older items missing coordinates, subject to separate time and transfer limits. Page images, words and reprocessing do not increase the daily record counter. The rotation now includes 17 additional collections of periodicals, government documents, historical newspapers and other materials.

## Version 1.4.1

In the [page search pilot](https://earchive.ae/research.html#q=اين%20تنتشر%20قبيلة%20آل%20بوشامس؟), choose “مواضع النص” or “تأشير المواضع”, then “فتح قارئ المجلد” to read the available pages. The reader requests the file by identifier and matches search terms in your browser.

## Version 1.4.0

Try the [Al Bu Shamis question](https://earchive.ae/search.html?q=اين%20تنتشر%20قبيلة%20آل%20بوشامس؟) and open the Trucial States boundary file `FO 371/140133`. Choose **فتح قارئ المجلد** (Open volume reader) and **الموضع التالي** (Next match). The reader starts with two occurrences of “Al Bu Shamis” on [page 14](https://agda.ae/ar/archives/TNA/FO/371/140133?page=14). The indexed edition has 15 occurrences across 10 pages. The archive provides machine-readable text for 44 of 55 pages. Each page links back to the original. Text © UAE National Library and Archives via the [Arabian Gulf Digital Archives](https://agda.ae/en/terms-use).

With source previews enabled, eArchive selects a reader based on what the archive makes available for each document, volume, newspaper or magazine issue.

- **Page scans** from the Internet Archive and Qatar Digital Library can show word highlights when coordinates align with the image. For an Internet Archive item without a precomputed layout, the reader can process a single public DjVu XML file of up to 32 million bytes on demand.
- **Document text** from the Arabian Gulf Digital Archives, Foreign Relations of the United States (FRUS) and direct text files shows the name in context. The question, title and catalogue description remain unmarked.
- **Direct PDFs** accessible to the browser up to 32 MiB can show matches on pages with readable text layers. You can switch to the native PDF viewer.

The reader fetches source material and matches labels on your device. If only a catalogue description is available or a host blocks previews, follow the original source link. Text and coordinate coverage vary by page. Check the scan before citing a passage because optical character recognition can misread words.

## Version 1.3.0

The full question appears in bold above the results. Highlights appear only on the document itself. Try the [Al Bu Shamis question](https://earchive.ae/research.html#q=اين%20تنتشر%20قبيلة%20آل%20بوشامس؟) and open “تأشير المواضع” for scan 959 of the *Gazetteer*, volume I, part I. On printed page 822, “Āl Bū” ends one line and “Shāmis” starts the next. Two regions mark one occurrence. The mention alone does not establish where the tribe lived.

The viewer uses [word coordinates](https://openlibrary.org/dev/docs/api/search_inside) and follows the [IIIF model for matches spanning multiple lines](https://iiif.io/api/search/2.0/#multi-annotation-matches). If a page cannot be aligned with its coordinates, the source remains accessible without inferred marks.

## Version 1.2.0

- Ask a question in [page search](https://earchive.ae/research.html#q=Where%20did%20the%20Al%20Bu%20Shamis%20tribe%20live%3F). Check the subject, alternative spellings and the inferred intent. You can edit them, switch to word ranking or put a name in quotation marks to disable name expansion.
- Expand the semantic suggestions panel to explore additional pages within the same filters. These suggestions may omit the search terms. They are excluded from the match counts and citation log.
- [About](https://earchive.ae/#about) includes a share button and links to the Arabic and English guides in PDF, Word and Markdown.

The [extended name index](public/indices/name-authority/about.json) covers 8,941 Wikidata entities and 395 former official names. Language coverage varies by source. The semantic model uses a sample of 100,000 pages. Ongoing full-text indexing feeds a larger, separate index. [Method and limits](docs/semantic-search.md).

## Version 1.1.0

- [About](https://earchive.ae/#about) shows the application version, build identifier and time in UTC. [Build metadata](https://earchive.ae/version.json) includes the full Git commit when available. Index updates have their own revision.
- In [Settings](https://earchive.ae/#settings), toggle automatic source previews. Open a result to view available files and use the download options or the original link below. Some providers offer only a description or require permission.
- Focus the search field to revisit up to 40 distinct searches in this browser. Repeat a search, remove one title, clear the list or pause recording. Manually saved searches are independent.

[Illustrated release notes](docs/releases.en.md)

## Page search pilot

[Search a sample of 100,000 pages](https://earchive.ae/research.html) drawn from 910 items in 267 collections. Choose the historical press example to find variant names of Beirut and Istanbul in newspapers from 1925–1935. Open the original scan, edit the aliases, narrow by title or collection country and export a RIS citation or a JSON search log.

The browser requests index partitions from eArchive and performs matching locally. A scan can contain separate articles, so verify word order and context. Matches from the Gulf document supplement appear separately. This sample reuses indexed material and contributes no new records to the daily count.

To rebuild, fetch the history of the `text-index` branch and run [the index builder](pilot_index.py). After starting a production preview, run `APP_URL=http://localhost:3000 npm run test:pilot`. Run `node compare-pilot.mjs` to compare query planning with the page index and ranking held constant. The 32 known pages are development checks. Assessing relevance requires independent review.

## Find records about Sharjah from 1950 to 1971

1. [Search the Arabian Gulf Digital Archive for الشارقة](https://earchive.ae/?scope=records&countries=AE&archives=agda&from=1950&to=1971&q=الشارقة).
2. Open **بحث متقدم** (advanced search). Enter `الشارجة | Sharjah | Sharga` under **تسميات بديلة** (alternative names) and choose **تطبيق وبحث** (apply and search). You can also adjust the date range, choose a language or select multiple countries and archives.
3. Open the original record to check the context. Choose **حفظ البحث** (save search) to revisit it under **المحفوظات** (saved items). Select **تحديث النتائج** (refresh results) to run the same search again.

## How the app chooses names

The app uses [GeoNames](https://www.geonames.org/), [Wikidata](https://www.wikidata.org/) and Wikipedia redirects. Historical labels are marked when the source flags them or records an elapsed end date. A place’s extent may change over time. Check the document context and edit or remove suggested names in advanced search.

The app considers up to 12 alternatives. Page and library indexes evaluate each variant separately. Live services receive smaller subsets to limit requests. Matching words on a page do not guarantee adjacency or that the words belong to one article. Coverage depends on available indexes and retrieving further batches.

The geographic index adapts GeoNames data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [snapshot and changes](public/indices/world-places/about.json). The packaged topic fallback uses selected CC0 Wikidata names. See [index_world_places.py](index_world_places.py) and [index_topics.py](index_topics.py) for rebuild instructions.

## User guides

| Language | Read on GitHub | Download |
| --- | --- | --- |
| English | [User guide](docs/guide.en.md) | [PDF](docs/guide.en.pdf) · [Word](docs/guide.en.docx) |
| العربية | [دليل المستخدم](docs/guide.ar.md) | [PDF](docs/guide.ar.pdf) · [Word](docs/guide.ar.docx) |

## Understanding the results

- **Full text.** Some records have only a catalogue description. Choose **داخل النصوص المتاحة فقط** to search available text. Check the scanned page before quoting it. Optical character recognition can misread names and dates.
- **Coverage.** Search access varies by source. [Indexing status](https://earchive.ae/#indexing) shows progress and new records in the 24 hours preceding the latest measurement. The opening balance is excluded. Several records can describe the same work.
- **Prices and rights.** Prices default to UAE dirhams. Confirm the edition, condition, shipping costs and current price with the seller. Images, texts and recordings remain subject to the terms of their sources and rights holders.

## Privacy and saved searches

You can search without an account. Search terms may be sent to enabled sources and services that identify alternative names. The browser stores settings, saved items and saved searches on your device. Backup files include settings and saved items. Search history stays in the browser. Clearing site data can erase these records.

## Run locally

Use Node.js 24. From the root of a cloned repository, run

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000/). To test the production build, stop the development server to free port 3000. Build the static site and its partitioned search indexes in `dist/`, then start the preview server.

```sh
npm run build
npm run preview
```

Keep the preview server running and use a second terminal for the tests. Browser tests expect Chromium at `/usr/bin/chromium` on Linux.

```sh
APP_URL=http://localhost:3000 npm test
```

## Data branches

The app reads bundled indexes and data updated by [GitHub Actions workflows](.github/workflows).

| Branch | Contents |
| --- | --- |
| `catalogues` | Archival catalogues and international collections |
| `library-index` | Digital library holdings |
| `text-index` | Word indexes for pages and documents, plus community news |
| `country-index` | Country records and constitutional texts |
| `activity` | New records by time of first appearance |
| `prices` | New and used book offers |

[Historical technical notes in Arabic](docs/technical-notes.ar.md) · [MIT software license](LICENSE)

Developed by Eisa Alshamsi · [eisa.alshamsi@gmail.com](mailto:eisa.alshamsi@gmail.com)
