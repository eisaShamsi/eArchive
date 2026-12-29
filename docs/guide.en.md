<img src="images/guide-118/earchive.png" width="188" alt="أرشيف عيسى | eArchive">

# eArchive user guide

Version 1.28.0 · 29 December 2026 · [PDF](guide.en.pdf) · [Word](guide.en.docx) · [العربية](guide.ar.md)

Use [eArchive](https://earchive.ae/) to find books, documents and newspapers, compare accounts and cite sources. If you have an identifier or PDF, start in [Research library](https://earchive.ae/#library). You can work without an account.

![Choose the interface language at the top of the page and the language of the material beside the search box.](images/guide-125/en-home.png)

*Choose the interface language at the top of the page and the language of the material beside the search box.*

Try **Sharjah** with **All materials** and **All languages** selected. Choose **Search**, open a result, check the date and select **Save to project**.

> **Choosing a language**
>
> The interface supports Arabic, English, French, Spanish and Simplified Chinese. Select English to follow these examples. Source titles and excerpts keep their original language.

## Contents

- [Set up a research project](#part18)
- [Add a reference by identifier](#part19)
- [Extract details from a PDF](#part20)
- [Follow references cited in a PDF](#part21)
- [Import a list of references](#part25)
- [Highlight and comment on an attachment](#part26)
- [Import and export a set of references](#part22)
- [Review possible duplicates](#part27)
- [Create citations and footnotes](#part23)
- [Cite directly in Microsoft Word](#part28)
- [Update citations in a Word file](#part29)
- [Correct a citation locator](#part30)
- [Check how a course uses a source](#part24)
- [Turn a question into a search](#part2)
- [Narrow results and export references](#part3)
- [Open and cite a document](#part4)
- [Search within pages](#part5)
- [Highlight words on a scan](#part6)
- [Trace families and lineages](#part7)
- [Compare names across languages](#part8)
- [Check source independence](#part9)
- [Review conflicting accounts](#part10)
- [Read scores and save your report](#part11)
- [Find an archive or library](#part12)
- [Find local stories and historical issues](#part13)
- [Save items and repeat searches](#part14)
- [Compare book editions and prices](#part15)
- [Read indexing figures](#part16)
- [Change settings and move saved items](#part17)

<a id="part18"></a>

## Set up a research project

Open [Research library](https://earchive.ae/#library) and choose **New project**. Name it after your research question. For a study of memoirs, for example, you might create folders for authors and periods.

![Choose a project and folder before adding or importing a reference.](images/guide-126/en-library.png)

*Choose a project and folder before adding or importing a reference.*

1. Open a search result and choose **Save to project**. Select a project, or use **From bookmarks** in the library to add a saved item.

2. Use **New folder** to build a hierarchy. With **Organize reference**, you can assign several folders, add tags, set a priority and record a note. Each project keeps its own notes.

3. Search by title, author, tag or note. A folder includes items in its subfolders. Deleting a folder leaves the references in the project.

> **Protect your work**
>
> Projects are local to this browser. Choose **Back up library** before changing devices. Store the JSON file privately. **Restore backup** adds independent copies of the projects, including notes and folders.

<a id="part19"></a>

## Add a reference by identifier

In a [library project](https://earchive.ae/#library), choose **Add by ID**. Enter one identifier or paste a DOI or PubMed link. Choose **Look up**. The archive checks local books first for an ISBN and can send the ID to an external catalogue.

![Compare the record with your copy. Use the vertical bar | between authors.](images/guide-125/en-identifier.png)

*Compare the record with your copy. Use the vertical bar | between authors.*

1. **DOI** identifies a work such as a journal article. Try **10.1038/nature12373**. Check the journal, issue and pages under **Publication details**.

2. **ISBN** identifies a book edition. Try **9789948168515**. Compare the edition and publisher with your copy.

3. **PMID** identifies a PubMed record. Try **31452104**. A PMID differs from the article’s DOI and the PubMed Central number.

> **Before you save**
>
> Correct the fields and choose **Save reference**. The title is required. A duplicate in the same project keeps its existing notes and tags. If there is no match, check the ID and try again.

<a id="part20"></a>

## Extract details from a PDF

Choose **Import PDF** in the destination project. Select one PDF of up to 50 MiB on your device. The browser reads the file locally.

![This sample PDF illustrates what the browser can read from file properties and the first two pages.](images/guide-126/en-pdf.png)

*This sample PDF illustrates what the browser can read from file properties and the first two pages.*

1. Check the title, author names, year, publisher and reference type. A PDF can list the scanner operator as author or the scan date as the publication year.

2. If you see several IDs, select the correct **Document ID** yourself. Choose **No ID** if none matches. To check a catalogue, choose **Look up**. Only the selected identifier is sent.

3. Correct the fields. To attach the original, check **Keep a copy of the PDF with this reference in this browser** before choosing **Save reference**. Leave it unchecked for details only.

> **Scanned or locked files**
>
> This import does not run OCR. An image-only scan may need manual entry. For a protected file, use an accessible copy you are authorized to open.

<a id="part21"></a>

## Follow references cited in a PDF

If an article is relevant to your topic, follow its citations to the original sources. Save each work with its own title and author.

![In this sample PDF, the page number helps you find the entry in the bibliography.](images/guide-125/en-references.png)

*In this sample PDF, the page number helps you find the entry in the bibliography.*

1. After choosing the PDF, review **References in this PDF**. The importer looks for a bibliography heading in the last eight pages and extracts up to 40 explicit identifiers from the reference text.

2. Select one identifier and choose **Look up**. Compare the title, author and year with the entry in the bibliography, then choose **Save reference**.

3. To save a second work, choose **Import PDF** again. To switch back before saving, choose **Back to PDF metadata**. Check the original sources before citing them.

> **If a citation is missing**
>
> A bibliography may start earlier, exist only as a scan or contain no identifiers. Copy a legible identifier into **Add by ID**, or search by the title and author.

<a id="part25"></a>

## Import a list of references

In the destination project or folder, choose **Import references in bulk**. Use up to 1,000 entries. Paste one DOI, ISBN or PMID per line or choose a single-column UTF-8 TXT or CSV file up to 1 MiB.

![Review the list locally before sending any selected identifiers to catalogues.](images/guide-126/en-batch.png)

*Review the list locally before sending any selected identifiers to catalogues.*

1. For a PDF bibliography, choose a PDF with selectable text up to 50 MiB. Leave the page fields blank for automatic detection, or enter the first and last PDF page numbers yourself.

2. Choose **Preview locally**. Compare entries with the original, then use **Look up selected** for up to 50 identifiers at a time. Repeat for the next group. **Stop** keeps completed results for review.

3. Correct titles, authors and dates. Select the records to keep and choose **Save selected ready entries**. Check your project before starting another list.

> **When an entry has no ID**
>
> Check the extracted text against the printed reference. Lines can split or join on multi-column pages. Only accept a record whose details you verified.

<a id="part26"></a>

## Highlight and comment on an attachment

On a reference card, open **PDF attachments** and choose **Attach PDF** if needed. Choose **Read and annotate**. This example uses page 1 of a sample document about coastal archives.

![The highlight marks the quotation. The private comment suggests checking the customs ledger.](images/guide-126/en-annotations.png)

*The highlight marks the quotation. The private comment suggests checking the customs ledger.*

1. Select a passage on a single page. Compare the extracted quotation with the page, especially when the PDF combines letters or has several columns. Image-only pages may lack selectable text.

2. Choose a highlight colour, add a private comment and select **Save quotation**. Reopen the quotation to return to its page. The highlight follows the page when you zoom.

3. Copy the quotation or edit the comment. Keep the author’s words separate from your interpretation. Check the printed page number before citing.

> **Keep your originals**
>
> The library’s JSON backup includes quotations, comments, highlight positions and file fingerprints. Store the PDFs separately. After restoring, attach the exact original files. A new scan or a resaved PDF can have a different fingerprint.

<a id="part22"></a>

## Import and export a set of references

Use RIS to move references between applications. To transfer a PDF record without an ID or link, use the library’s JSON backup. RIS cannot carry the local file fingerprint.

![The preview distinguishes new entries, duplicates and invalid records.](images/guide-125/en-ris.png)

*The preview distinguishes new entries, duplicates and invalid records.*

1. Open the project or folder and choose **Import RIS**. Select a UTF-8 file containing up to 1,000 entries and no more than 2 MiB.

2. Check the preview. Each record needs a title and a valid DOI, ISBN, PMID or HTTPS link. Clear unwanted entries, then choose **Import selected**. The library checks the whole project for duplicates.

3. To export, filter your project and choose **Export references (RIS)**. The file includes all matching references, including those beyond the first page.

> **Check editions and chapters**
>
> Two chapters can share a book’s ISBN. Check their titles and page ranges. RIS import skips personal notes, tags and attachments. Existing project notes stay in place.

<a id="part27"></a>

## Review possible duplicates

Choose **Review duplicates** in a project. A matching title, author and year can point to the same work or different editions. This example uses two fictional records.

![Compare sources and publishers before deciding which record should supply the main fields.](images/guide-126/en-duplicates.png)

*Compare sources and publishers before deciding which record should supply the main fields.*

1. Compare each proposed pair. Check identifiers, language, publisher, edition and page numbers. If a match is uncertain, leave the records separate.

2. Choose **Use as primary** for the record you trust. Check **Merged record preview**. The primary record supplies conflicting details and the other fills missing fields.

3. Check the confirmation box and choose **Merge references** only after checking the preview. The combined record retains folders, tags, notes and annotations.

> **Before merging**
>
> Back up the project and keep your original PDFs. A merge replaces two records in this project. If the records changed during review, reopen them and compare the new details.

<a id="part23"></a>

## Create citations and footnotes

Choose **Cite** beside one source or filter a project and choose **Cite references**. Check the number of sources included.

![Check both books in the bibliography. Scans sharing one archival file reference can share an entry.](images/guide-125/en-citation.png)

*Check both books in the bibliography. Scans sharing one archival file reference can share an entry.*

1. Select **In-text citation**. Choose APA 7, MLA 9, Chicago 18 author–date, Harvard, IEEE or Vancouver. The bibliography uses the selected style.

2. Select each reference and enter a page range, chapter, section, volume or paragraph as needed. These locations apply to the current citation session. Check printed pages against scan numbers.

3. **Footnotes** uses Chicago 18. In Vancouver, the text shows a number and the footnote carries the location. Check **Bibliography** against the originals, then copy or download the text.

> **Choose a file**
>
> **Download Word file** creates editable footnotes and a bibliography. **CSL-JSON** carries source details and locations without project notes or tags.

<a id="part28"></a>

## Cite directly in Microsoft Word

Choose **Word add-in** in the library or open [Word setup](https://earchive.ae/word.html?lang=en). To use a separate Word document instead, choose **Download Word file** in the citation window.

![Download word.xml to install the task pane. The browser also supports preview and copy.](images/guide-126/en-word.png)

*Download word.xml to install the task pane. The browser also supports preview and copy.*

1. In Word for the web, open an editable document. Under **Home**, choose **Add-ins**, then **More Add-ins** and **Upload My Add-in**. Select word.xml. If uploads are disabled, contact your Microsoft 365 administrator.

2. Open eArchive in Word and choose **Open JSON or RIS**. Use a library backup or RIS export if **Read local library** finds nothing. Word can use separate storage. Choose a project and up to 200 references.

3. Choose an in-text citation, footnote or bibliography. Select the active source and page for a single citation. Review the preview, place the cursor and choose **Insert in Word**. Insertion follows any selected text.

> **What updates automatically**
>
> Word numbers its native footnotes. The citation text and bibliography stay as inserted. Keep the same set and order for numeric styles. With WordApi older than 1.5, copy the preview into a footnote manually.

<a id="part29"></a>

## Update citations in a Word file

If you correct a source or change citation styles, you can update a copy on your device. The text you wrote outside the citation fields stays intact.

![Changing the in-text style from APA 7 to MLA 9 keeps the footnotes in Chicago 18.](images/guide-127/en-refresh.png)

*Changing the in-text style from APA 7 to MLA 9 keeps the footnotes in Chicago 18.*

1. Open **Academic citations** for up to 200 references. Enter page numbers if needed. Select **Updatable Word file** and choose **Download Word file**. Keep the original.

2. Open [Update a Word file](https://earchive.ae/word.html?lang=en#refresh). Choose **Read local library** or **Open JSON or RIS**. Select the project containing all the original references with your corrections.

3. Select **Choose DOCX** and open the file you exported, up to 20 MiB. Keep the original style or choose another, then select **Preview changes**.

4. Check the citations, footnotes and bibliography. Choose **Download updated copy**. Formatting inside the fields may reset. The original file stays unchanged.

> **If the update stops**
>
> Check that every source is present in the project and that identifiers and editions match. If you edited text inside a field, keep your edits and try the original copy.

<a id="part30"></a>

## Correct a citation locator

To correct a page number, preview the [updatable Word file](https://earchive.ae/word.html?lang=en#refresh) in your browser or the task pane. Files exported with this option in 1.27.0 still work. Citations inserted at the cursor need manual edits.

![In this example the cited page changes from 42 to 45.](images/guide-128/en-locator.png)

*In this example the cited page changes from 42 to 45.*

1. After the preview, expand **Edit citation locators**. Choose the work under **Source in document**. The list follows the order of the original document.

2. Choose a page, chapter, section, volume or paragraph. Enter the printed number or range. To undo location edits for every source, choose **Reset all locators**.

3. Select **Preview changes** again. Check the citation and footnote against the source, then choose **Download updated copy**.

> **Working in Word**
>
> In the task pane, select **Open Word document**. The pane reads the file when you choose **Preview changes**. Preview again after any edits. Choose **Open copy in Word** if available, then save the new document under a new name. The original stays intact. If Word cannot read the file, use **File on this device** or the browser.

<a id="part24"></a>

## Check how a course uses a source

Open [Academic archive](https://earchive.ae/#academic). Search **Institutions** by name or acronym and filter by country and sector. Try defence, security or economics.

![Search for the journal by ISSN 2812-5509 and verify its publisher.](images/guide-125/en-academic.png)

*Search for the journal by ISSN 2812-5509 and verify its publisher.*

1. In [Readings and publications](https://earchive.ae/#academic?tab=works&q=9780262550420), try **9780262550420**. Compare the courses, terms, editions and sections assigned. The original reading list shows whether a text was required or recommended.

![One MIT course required a reading in 2011. Another listed the book as optional in 2012.](images/guide-125/en-reading.png)

*One MIT course required a reading in 2011. Another listed the book as optional in 2012.*

2. **Affiliated research** retrieves work by affiliated authors from OpenAlex. Check the syllabus separately to establish teaching use.

3. In [Scholarly journals](https://earchive.ae/#academic?tab=journals&q=2812-5509), search by title or ISSN. A publisher match is a lead. Use **University archives** for links to institutional collections.

> **Read the original**
>
> Available summaries follow the interface language. Compare machine translations with the original. To limit online sharing of public summaries, turn off **Translate public summaries online** in Settings.

<a id="part2"></a>

## Turn a question into a search

Ask “Where does the Al Bu Shamis tribe live?” Check which name eArchive picked out. A record may mention the tribe without identifying where its members lived.

![In Advanced search, add historical spellings of a place name.](images/guide-118/en-advanced.png)

*In Advanced search, add historical spellings of a place name.*

1. Open **Advanced search** or **Edit subject and names**. Enter **Khaur al Madfaq** under **Main subject**. Use **Focus** for an aspect such as trade.

2. Under **Alternative names**, enter **Khor al Madfaq | Khor Midfaq**. Remove spellings that refer to another place.

3. Choose **Titles only** for works with the name in their titles or **Available full text only** for mentions within documents. Select **Apply and search**.

> **Finding studies**
>
> Try [national strategic planning](https://earchive.ae/search.html?within=literature&q=National%20strategic%20planning) under **Books, references and studies**. Read the abstracts to assess relevance.

<a id="part3"></a>

## Narrow results and export references

Try [Sharjah from 1950 to 1971](https://earchive.ae/search.html?scope=records&countries=AE&archives=agda&from=1950&to=1971&q=Sharjah) to see how country, archive and date filters work together.

![Cross-check appears above the results for national strategic planning.](images/guide-118/en-results.png)

*Cross-check appears above the results for national strategic planning.*

1. Use **Restore automatic detection** to clear any manual names. In **Advanced search**, choose the United Arab Emirates and the Arabian Gulf Digital Archive (AGDA). Set **From year** to 1950 and **To year** to 1971. Select **Apply and search**. Sort by year.

2. Open **Search scope and source status**. Results can change as catalogues respond. Retry unavailable sources or use **Load more sources** when offered.

3. Return to the planning example. Choose **References only** where available, then **Download references (RIS)** to export eligible results across pages. In your library project, choose **Import RIS** to review the entries.

> **If results are scarce**
>
> Remove the year limits first. They can exclude undated records and later publications describing earlier events.

<a id="part4"></a>

## Open and cite a document

Find the 1968 Sharjah police regulation in the results. Check that the title, year and reference **FCO 8/121** agree with the archive record.

![The search query “Sharjah” appears above the original title, reference and year.](images/guide-118/en-record.jpg)

*The search query “Sharjah” appears above the original title, reference and year.*

1. Select the result title. The details window shows your **Search query** at the top. Read the description and check digital availability.

2. Choose **Open volume reader** when available or preview the document. Check the file format, size and terms of use before downloading.

3. Under **Source links**, choose **Copy source link**. Record the archive, title, year, reference, folio or page and access date.

> **If the reader is missing**
>
> Choose **Open original source** and follow the reference. Some archives require permission to view scans.

<a id="part5"></a>

## Search within pages

Use [Search archive texts](https://earchive.ae/research.html#q=Khaur%20al%20Madfaq) to locate a passage in a sample of indexed pages and a Gulf documents supplement. The general search covers additional material.

![The result for Khaur al Madfaq links to File 0255 Boundaries and the relevant scan.](images/guide-118/en-pilot.png)

*The result for Khaur al Madfaq links to File 0255 Boundaries and the relevant scan.*

1. Enter **Khaur al Madfaq**. Open **Query interpretation**, then **Edit**. Use **Add topic** to require two subjects on one page. **Research focus** affects ranking.

2. Adjust the dates as needed. For the Gulf supplement, select documents and **All countries**, keep the supplement enabled and choose **Apply and search again**.

3. Expand **Other matches in this item** to compare pages. Save the location with **Copy citation** or **RIS**.

> **Related passages**
>
> Choose **Explore pages with similar meaning**. Read suggested pages carefully because the exact wording may differ.

<a id="part6"></a>

## Highlight words on a scan

In the [Khaur al Madfaq results](https://earchive.ae/research.html#q=Khaur%20al%20Madfaq), find **IOR/R/15/4/3**. Choose **Highlight matches** and open image 128.

![The historical spelling appears on folio 64r, image 128, in the Qatar Digital Library.](images/guide-118/en-highlight.png)

*The historical spelling appears on folio 64r, image 128, in the Qatar Digital Library.*

1. Open **Highlight options**. Start with **Automatic**. Choose **Contiguous phrase only** for consecutive words in order or **Any word in the phrase** for scattered matches.

2. Choose a spelling or **Search within this item**. Change the colour or show only the current match. Use **Select area** or **Image range** where available.

3. Choose **Copy match citation** and check the printed folio. Click the image in the highlight viewer. Press Enter for the next match or Shift + Enter for the previous one.

> **Missing highlights**
>
> Some scans lack word coordinates. Inspect the original and try another spelling.

<a id="part7"></a>

## Trace families and lineages

Start with the [Qasimi family in Sharjah](https://earchive.ae/search.html?scope=genealogy&familyType=chart&familyPlace=Sharjah&q=Qasimi) or select **Genealogy and population records**. Decide whether you need a chart, a record of an event or a mention of a name.

![The Qasimi chart is indexed under the spelling “Qāsimi” in the 1915 Gazetteer.](images/guide-118/en-family.png)

*The Qasimi chart is indexed under the spelling “Qāsimi” in the 1915 Gazetteer.*

1. Enter **Qasimi**, select **Family tree or pedigree chart**, enter **Sharjah** for the place and choose **Name and variants**.

2. Try **Exact phrase** to distinguish similar names. For wider coverage, remove the place or broaden the record type.

3. Note the original spelling, relatives, relationships, place and date. Check an independent birth, marriage or death record.

> **Before confirming a relationship**
>
> In the [Al Bu Shamis search](https://earchive.ae/research.html#q=Al%20Bu%20Shamis), open page 82 of **FO 464/36**. Compare other matches in this file. A repeated name cannot establish kinship. Protect living people’s privacy.

<a id="part8"></a>

## Compare names across languages

Start with [Khaur al Madfaq](https://earchive.ae/research.html#q=Khaur%20al%20Madfaq) and open **Cross-check**. It compares loaded results in general search, full-text search and **Saved**.

![The linked names returned six distinct references from two providers.](images/guide-118/en-compare.png)

*The linked names returned six distinct references from two providers.*

1. Choose one claim and one subject. If multiple names appear, open **Compare names** to see which spellings a reference or identifier links.

2. For the same place, enter **Khaur al Madfaq | خور المدفق**. Verify both names before you select **Compare evidence**. Use **Unlink names** to check each separately.

3. **Include the page index** can add evidence outside your filters. Choose **Excerpts only** to read available passages.

> **Dating an event**
>
> Try [Sultan bin Salim and Ras al Khaimah](https://earchive.ae/research.html#q=What%20is%20the%20relationship%20between%20Sultan%20bin%20Salim%20and%20Ras%20al%20Khaimah%3F). Open **Historical context of the relationship**. Compare the year in the excerpt with the file date. Download your report before editing terms to preserve your review decisions.

<a id="part9"></a>

## Check source independence

Open [Khor al Odaid](https://earchive.ae/research.html#q=Khor%20al%20Odaid) and expand **Cross-check**. Choose **Oldest first** and look for Lorimer. To search without name expansion, enclose the phrase in straight quotation marks.

![Two 1915 volumes share an author. Each has its own link and page index match.](images/guide-118/en-origin.png)

*Two 1915 volumes share an author. Each has its own link and page index match.*

1. Expand **Check source independence**. Where available, **Potentially independent sources** lists attributed excerpts, with one per provider and possible origin.

2. Check the author or creator, then the publisher if the author is missing. Repeated names count once for support. Two libraries may hold the same work.

3. Open **Compare accounts and source origins**. Check file numbers, shared citations and similar passages. Follow references back to the earliest available account.

> **A count of zero**
>
> Index matches can lack excerpts or named authors. Read the scans before drawing conclusions.

<a id="part10"></a>

## Review conflicting accounts

An Arabic record gives 1920 as the birth year. An English biography gives 1921. Compare places and relatives before linking the names.

![This fictional example shows each year alongside the original wording.](images/guide-118/en-conflict.png)

*This fictional example shows each year alongside the original wording.*

1. Check that both excerpts describe a birth using the same calendar. Look for negation, uncertainty and misread digits.

2. Choose **Supports**, **Contradicts** or **Inconclusive**. Leave unchecked records at **Not reviewed**. Inconclusive evidence stays in the report and leaves the active comparison.

3. Preserve unresolved accounts and seek another record. Different opening dates may reflect separate phases.

> **Automatic comparison**
>
> eArchive checks explicit birth, death, founding, opening, publication and closure dates in Arabic, English, French, Spanish, Chinese, German, Portuguese and Turkish. In the first seven languages, a population comparison requires the place, year (CE) and count in one sentence.

<a id="part11"></a>

## Read scores and save your report

Open the [planning search](https://earchive.ae/search.html?within=literature&check=1&q=National%20strategic%20planning). Check how many providers contributed evidence and how much support remains after review.

![Two providers without a matching excerpt give 2/5 for coverage. Support awaits review.](images/guide-118/en-score.jpg)

*Two providers without a matching excerpt give 2/5 for coverage. Support awaits review.*

1. **Evidence coverage** awards one point per provider up to four, plus one for a matching excerpt.

2. **Strength of support after review** groups related sources. Count one point per supporting provider up to three, one for a supporting excerpt and one for at least three supporting origins across multiple providers.

3. Contradictions, conflicting dates or values and language alerts can pause scoring.

4. **Download comparison report** saves all available evidence and decisions as HTML. Read it offline and follow links online.

> **Before sharing**
>
> Review your query and decisions. Scores cannot establish whether a claim is true.

<a id="part12"></a>

## Find an archive or library

Open the [archive and library directory](https://earchive.ae/#archives) if you know which institution might hold a document or need to check a catalogue directly.

![The first field filters institutions. The second searches for material in their catalogues.](images/guide-118/en-directory.jpg)

*The first field filters institutions. The second searches for material in their catalogues.*

1. Enter **AGDA** in **Filter directory**. Filter by country or source type. Try **Bombay** and review the source for alternative names such as **Mumbai**.

2. Enter **Sharjah** in **Catalogue search terms**. **Search all integrated archives** sends the query to all enabled integrated archives, even when the directory shows a single country.

3. To keep a particular catalogue handy, choose **Pin link** and save it in Settings.

> **External catalogues**
>
> A link can open the institution’s search page. If the scan is unavailable, use the reference number to request a copy. Check reproduction terms.

<a id="part13"></a>

## Find local stories and historical issues

Select **Community news** in the material menu. Try [graduation](https://earchive.ae/search.html?scope=community&q=graduation), a city such as **Dubai** or a person’s name. Refine the country and period in Advanced search.

![News cards show the headline, periodical and publication date when available.](images/guide-118/en-community.jpg)

*News cards show the headline, periodical and publication date when available.*

1. Open the original article. Record the date of the event and the publication date separately. A report may appear a day later.

2. To look for a complete issue, choose **Newspapers and issues** or **Magazines and issues**. Search by title and year. Verify the masthead, issue number and printed page.

3. Try spelling variants in full-text search. Faded ink or adjacent columns can cause transcription errors. Check the scan.

> **Repeated stories**
>
> Compare bylines and agency credits. If three papers repeat a single release, trace it to that common origin and seek an independent account.

<a id="part14"></a>

## Save items and repeat searches

Click the empty search field to see earlier searches. Type part of a name to narrow the list, then select an entry.

![Control whether new phrases are stored in Recent searches.](images/guide-118/en-recent.jpg)

*Control whether new phrases are stored in Recent searches.*

1. The browser keeps up to 40 phrases locally. Turn off **Save new searches** to stop recording them or use **Clear list** to remove previous entries.

2. Select the bookmark on a card to keep that item in **Saved**. To keep a query with its filters, choose **Save search** on the results page.

![The saved Sharjah search retains the years, country and archive.](images/guide-118/en-saved.jpg)

*The saved Sharjah search retains the years, country and archive.*

3. Open **Saved**, then **Saved searches**. Choose **Refresh results** to repeat the search. Counts can change as indexes grow.

> **Zero saved items**
>
> Check your saved searches. You can save a query without bookmarking a record.

<a id="part15"></a>

## Compare book editions and prices

Choose **Books and editions** to search by title or author. To browse available second-hand copies, try **Used books** without entering a query.

![Refine the list of used books by condition and seller.](images/guide-118/en-used.png)

*Refine the list of used books by condition and seller.*

1. Select a condition and seller. Open a card and compare the author, translator, publisher, year, edition and **ISBN** where available.

2. Choose **Compare prices** when offered. Compare copies with similar bindings, condition and number of volumes. Change the display currency under **Prices and currency** in Settings.

3. Open the seller’s page to check the current description, price, availability and shipping charges. Listings can change between visits.

> **Citing a page**
>
> Check the printed page in the copy you consulted and cite that edition. Another edition of the same title can have different pagination.

<a id="part16"></a>

## Read indexing figures

Open [Indexing](https://earchive.ae/#indexing) and check the measurement time. Look for notices about earlier or incomplete data before quoting any totals.

![This example shows an earlier measurement from 26 December 2026. Check the page for updated figures.](images/guide-118/en-status.jpg)

*This example shows an earlier measurement from 26 December 2026. Check the page for updated figures.*

1. The counter compares new record identifiers in the last 24 hours, excluding the initial import, with a daily target of one million. Open **Record breakdown and counting method** for details.

2. One record can describe an entire volume. Check indexed text coverage for searchability and word coordinates for highlights on scans.

3. Expand **Community news**. Compare stories with issue records, volume records and searchable files. Read each collection’s scope before comparing completion rates.

> **Missing a name**
>
> A scan may still lack indexed text. Search by volume title or reference, check its printed index and consult the holding institution’s catalogue.

<a id="part17"></a>

## Change settings and move saved items

Open [Settings](https://earchive.ae/#settings) using the gear icon. Under **Appearance**, choose your interface language, theme and font. Save your changes.

![Choose what happens when you open a result.](images/guide-118/en-settings.png)

*Choose what happens when you open a result.*

1. Under **Opening search results**, enable **Preview sources in the app**. Your browser may contact the holding institution to load a file. With previews off, the source link remains available.

2. Before clearing browser data or changing devices, open **Backups and cloud storage**. Choose **Download backup** and store the **JSON** file privately.

![Use the restore option on the destination device.](images/guide-118/en-backup.jpg)

*Use the restore option on the destination device.*

3. Back up the destination device first. Choose **Restore from file** and select the backup. Check saved items and review imported sources before enabling them.

> **Privacy and version**
>
> Use **Back up library** separately for your projects. Enabled sources may receive search terms. Avoid sensitive details. Check **About** for the version and build.
