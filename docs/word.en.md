# eArchive for Microsoft Word

[Download word.xml](https://earchive.ae/word.xml) · [Preview in your browser](https://earchive.ae/word.html?lang=en) · [العربية](word.ar.md)

The eArchive task pane inserts an in-text citation, a native footnote or a bibliography into an editable Word document. If you exported an updatable DOCX, you can also correct page numbers and change citation styles in a new copy. You can use the browser for these updates without installing the add-in or Zotero.

## Install the task pane

1. Save **word.xml** from the link above. If your browser displays XML, use **Save as** and keep the .xml extension.
2. Open an editable document in Word for the web. Choose **Home → Add-ins → More Add-ins → Upload My Add-in**. Some versions place Add-ins on the Insert tab.
3. Select **word.xml**, choose **Upload** and open **أرشيف عيسى | eArchive** from your add-ins. Check that the manifest points to **https://earchive.ae/** before granting document read/write access. This permission lets the pane insert content at your cursor and read the open document when you request a preview of its updates.
4. If your account does not offer uploads, ask your Microsoft 365 administrator to deploy the XML manifest through **Integrated apps** and assign it to your account. For desktop testing, use Microsoft’s [Windows shared-folder catalogue](https://learn.microsoft.com/office/dev/add-ins/testing/create-a-network-shared-folder-catalog-for-task-pane-and-content-add-ins) or [Mac sideloading instructions](https://learn.microsoft.com/office/dev/add-ins/testing/sideload-an-office-add-in-on-mac). A web upload may be temporary.

## Bring your references into Word

1. In [Research library](https://earchive.ae/#library), choose **Back up library** for a JSON snapshot or filter a project and choose **Export references (RIS)** for a smaller file. Use JSON to include references with no identifier or link. Keep backups private.
2. In Word, choose **Open JSON or RIS**. JSON accepts a library backup up to 32 MiB. RIS accepts a UTF-8 file up to 2 MiB and 1,000 records. **Read local library** works only if Word has access to the same browser storage. An empty pane does not mean your projects were lost.
3. Choose a project. Search by title, author or identifier. Tick the references you need, up to 200 at once. **Select matches** adds the filtered results. Clearing the search keeps your selection.

![eArchive reference selection and citation preview](images/guide-126/en-word.png)

## Insert and verify

- **In-text citation** inserts the active source in the selected style. Choose a location such as a page and enter the number or range. For numeric styles, keep the same selected set and order for all insertions. Change the active reference without clearing the set.
- **Footnotes** uses a standalone Chicago 18 note. Word assigns the footnote number. If your version lacks WordApi 1.5, use Word’s **References → Insert Footnote** and paste the copied preview.
- **Bibliography** formats the whole selection. Start on an empty line. Verify the entries against your sources.

Place the cursor and choose **Insert in Word**. If text is selected, insertion follows it. Use Word’s Undo command to remove an insertion. Check the document before retrying an interrupted request.

## Writing direction in Word

Arabic references start on the right and English references on the left, even when the task pane uses another language. eArchive checks the first letter of each entry, skipping numbering, links and publication identifiers. Numeric citations such as [2] use the citation language.

When you insert or update text, an in-text citation follows the alignment of its surrounding prose. Each footnote is formatted independently. Start your bibliography in an empty paragraph so each entry can follow its own language. The add-in preserves centred and justified alignment.

Exported DOCX files include paragraph direction. In an open document, the add-in uses alignment and directional formatting for inserted text within the limits of Word's API. If the insertion point or a footnote number remains on the wrong side, click in the paragraph or footnote and choose **Home → Paragraph → Right-to-Left Text Direction** for Arabic. This retains the link. Previewing changes alone leaves existing paragraphs untouched.

## Insert linked citations and update the open document

In Word for the web, linked text inherits the paragraph formatting. You may need to restore italics or bold. The add-in checks the text and bookmark location before registering the link. If it cannot confirm a link, inspect the insertion first to avoid duplicating text or footnotes. Include the code in parentheses when requesting support.

This workflow requires WordApi 1.6 or later. Try it on a backup first. Save the document in Word as usual after editing.

1. Load your project and select references. Choose the insertion type, style, active source and page if needed. Place the cursor in the main text and choose **Insert linked**. Word numbers native footnotes. Start a bibliography on an empty line.
2. For a second quotation from the same source, change the page before the next insertion. Each occurrence keeps its own locator. Word stores bookmarks, matching keys and locator settings in the document. Keep your source project for future updates.
3. After revising a reference, reload your project. Under **Update citations in the open document**, choose **Preview changes**. To change a page range, chapter, section, volume or paragraph, open **Edit citation locators**. Preview again after editing or changing the style.
4. To coordinate numbering, select **Number by insertion order**. This uses each source’s first insertion even if paragraphs are moved later. This option rebuilds linked bibliographies using linked citations and footnotes only. Check for removed uncited works. Leave it unchecked to preserve independent selections.
5. Compare the current and proposed text. Choose **Locate in Word** to read the context, then **Apply to open document**. Formatting within changed fields may reset. If an operation is unconfirmed, inspect the document before retrying and use Undo if needed.

![Previewing a restored publication year in three locations using a simulated Word host](images/guide-129/en-live.png)

If a single bibliography bookmark is missing but its text remains, open your project and preview changes. Place the cursor in the first bibliography entry and select the relink action. The add-in checks the saved content and order before restoring the bookmark. Preview changes again to confirm. If the text differs, compare your edits with the saved version before continuing.

The pane stops if linked text was edited manually, a target has comments or nested content, or Track Changes is enabled. Inspect the location and keep your edits. If a bookmark is missing, undo the deletion in Word or forget the missing links. Forgetting missing links leaves the text intact. The limit is 200 linked locations, subject to available space for link data.

Pasted text and earlier static insertions remain independent. For DOCX exports created with **Updatable Word file**, use the separate copy workflow below.

## Update citations in a copy of a Word document

Starting with eArchive 1.27.0, you can correct a reference in your project or change citation styles and download an updated copy of your document. You can do this in your browser without installing the Word add-in.

1. Open **Academic citations** for up to 200 references. Choose a style and enter page numbers where needed. Select **Updatable Word file**, then **Download Word file**. Keep the original.
2. To try it out, open a copy in a compatible version of Word. Add a sentence in a separate paragraph outside the citation fields. Save the copy as DOCX, keeping the content controls and embedded XML data intact.
3. Open [Update a Word file](https://earchive.ae/word.html?lang=en#refresh). Choose **Read local library** or **Open JSON or RIS** to load the latest reference data. Select the project containing all the original references.
4. Choose the DOCX you saved, up to 20 MiB. The original style is selected by default. Try switching from APA to MLA, choose **Preview changes** and compare the current and proposed text.
5. Download the new copy. Check that your sentence is intact and review the page numbers, footnotes and bibliography. The file you opened stays unchanged. Manual formatting inside updated fields may reset.

If you edited the text inside a citation field, eArchive stops to protect your edits. Return to a copy with the original field text and make the correction in the project. If a reference is missing, has multiple matches or belongs to a different group of works, check the project, identifiers and editions. To change the set of references, create a new export.

Only DOCX files exported with **Updatable Word file** selected can be updated this way. Ordinary documents, PDFs and scans are unsupported. The file stores the locators you entered and opaque fingerprints for matching sources. It does not include your library or private notes.

## Correct a citation locator

The locator tells a reader where to find the passage in a source. In eArchive 1.28.0, you can correct it in the browser or the Word task pane, including in updatable files exported with 1.27.0.

1. Load the project and preview the DOCX as described above. Expand **Edit citation locators**. Under **Source in document**, select the work you cited. The list follows the order of the original document.
2. Under **Specify location**, choose a page, chapter, section, volume or paragraph. Enter the number or range printed in the source. If the passage is on page 45, replace 42 with 45. **Reset all locators** restores the original locations for every source in the file.
3. Choose **Preview changes** again after editing or resetting. If there are changes, check the proposed citation and footnote against the source, then choose **Download updated copy**. Keep the original for comparison.

![Changing the cited page from 42 to 45 in the preview](images/guide-128/en-locator.png)

## Update the document open in Word

1. Open the updatable DOCX in Word and save your work. In the task pane, load the matching project. Under **Update a Word file**, set **Document source** to **Open Word document**. The pane reads the active document through Office.js when you choose **Preview changes**.
2. Review the proposed changes. The pane checks the document again before creating the copy. If you edit the document, change the citation style or correct a locator, run **Preview changes** again and recheck the locators.
3. Choose **Open copy in Word** if available. Word opens a new document. Save it under a new name. You can also choose **Download updated copy**. Neither option overwrites the original.

If Word cannot read the active document, save a DOCX and select **File on this device**, or open [Update a Word file](https://earchive.ae/word.html?lang=en#refresh) in your browser. If Word cannot open the copy, preview again and download it.

## Scope and privacy

Inserting citations and bibliographies requires WordApi 1.1 or later. Opening a new copy requires WordApi 1.3. Reading the open document requires support for both File 1.1 and CompressedFile 1.1. The 20 MiB limit applies to both the open document and files on your device.

The pane loads Office.js from Microsoft. Your browser reads files locally. eArchive sends no project, attachment or document content to a citation service. The pane uses bibliographic fields, leaving project notes and annotations out of insertions. Word and your organization’s storage policies apply to anything inserted.

Imported projects are temporary snapshots. Reload the reference data after changes. There is no live synchronization. Text you copy or add with **Insert in Word** stays editable and requires manual updates. Word numbers native footnotes. linked citations can share numbering when you enable the insertion-order option.

The insertion, document reading and copy opening tests used a simulated Office host. Try these steps on a sample file in your version of Word before using them for a manuscript.

[Microsoft’s guide to sideloading on the web](https://learn.microsoft.com/office/dev/add-ins/testing/sideload-office-add-ins-for-testing)
