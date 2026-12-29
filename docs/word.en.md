# eArchive for Microsoft Word

[Download word.xml](https://earchive.ae/word.xml) · [Preview in your browser](https://earchive.ae/word.html?lang=en) · [العربية](word.ar.md)

The eArchive task pane inserts an in-text citation, a native footnote or a bibliography into an editable Word document. You can also preview and copy the same text in your browser. You can use eArchive without Zotero.

## Install the task pane

1. Save **word.xml** from the link above. If your browser displays XML, use **Save as** and keep the .xml extension.
2. Open an editable document in Word for the web. Choose **Home → Add-ins → More Add-ins → Upload My Add-in**. Some versions place Add-ins on the Insert tab.
3. Select **word.xml**, choose **Upload** and open **أرشيف عيسى | eArchive** from your add-ins. Check that the manifest points to **https://earchive.ae/** before granting document read/write access. This permission lets the pane insert content at your cursor.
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

## Update citations in a copy of a Word document

Starting with eArchive 1.27.0, you can correct a reference in your project or change citation styles and download an updated copy of your document. You can do this in your browser without installing the Word add-in.

1. Open **Academic citations** for up to 200 references. Choose a style and enter page numbers where needed. Select **Updatable Word file**, then **Download Word file**. Keep the original.
2. To try it out, open a copy in a compatible version of Word. Add a sentence in a separate paragraph outside the citation fields. Save the copy as DOCX, keeping the content controls and embedded XML data intact.
3. Open [Update a Word file](https://earchive.ae/word.html?lang=en#refresh). Choose **Read local library** or **Open JSON or RIS** to load the latest reference data. Select the project containing all the original references.
4. Choose the DOCX you saved, up to 20 MiB. The original style is selected by default. Try switching from APA to MLA and compare the current and proposed text in the preview.
5. Download the new copy. Check that your sentence is intact and review the page numbers, footnotes and bibliography. The file you opened stays unchanged. Manual formatting inside updated fields may reset.

If you edited the text inside a citation field, eArchive stops to protect your edits. Return to a copy with the original field text and make the correction in the project. If a reference is missing, has multiple matches or belongs to a different group of works, check the project, identifiers and editions. To change the set of references, create a new export.

Only DOCX files exported with **Updatable Word file** selected can be updated this way. Ordinary documents, PDFs and scans are unsupported. The file stores the locators you entered and opaque fingerprints for matching sources. It does not include your library or private notes.

## Scope and privacy

WordApi 1.1 or newer is required for direct citation and bibliography insertion. The pane loads Office.js from Microsoft. Your browser reads files locally. eArchive sends no project, attachment or document content to a citation service. The pane uses bibliographic fields, leaving project notes and annotations out of insertions. Word and your organization’s storage policies apply to anything inserted.

Imported projects are temporary snapshots. Reload the reference data after changes. There is no live synchronization. Text you copy or add with **Insert in Word** stays editable and requires manual updates. Word numbers native footnotes. eArchive does not renumber citations across independent selections. The XML manifest and insertion workflow were tested with a simulated Office host. Confirm compatibility in your Word installation before using it for a manuscript.

[Microsoft’s guide to sideloading on the web](https://learn.microsoft.com/office/dev/add-ins/testing/sideload-office-add-ins-for-testing)
