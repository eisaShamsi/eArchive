# البحث الدلالي في نصوص الأرشيف

تستخلص الواجهة موضوع البحث ومقصده من صيغ أسئلة معروفة. يمكن للباحث مراجعة الكلمات والتسميات التاريخية وتغيير المقصد والنطاق. عند التباس الاسم قد يمتنع المحرك عن توسيعه تلقائياً. لا يثبت ورود اسمين معاً وجود علاقة بينهما.

1. تطابق الصفحة كلمات تسمية واحدة على الأقل لكل موضوع مطلوب. في ملحق الخليج تُفحص العبارة المتجاورة. يظل ترتيب الكلمات في عيّنة الصور بحاجة إلى مراجعة الأصل.
2. يتغيّر ترتيب الصفحات المطابقة بحسب المقصد، مثل الموقع أو التجارة أو السيرة. تقتصر كلمات السياق المعروضة على كلمات مفهرسة في الصفحة أو المقتطف. يسبق الشاهد الذي وثّق التسمية غيره عند مطابقته قيود السؤال.
3. يتيح الاستكشاف الدلالي البحث عن صفحات متشابهة المعنى ولو لم ترد فيها الكلمات نفسها. راجع هذه المقترحات قبل الاستشهاد. قد يعكس التشابه لغة المطبوع أو أسلوبه، وقد تخطئ القراءة الآلية.

## كيف تقرأ النتيجة

في سؤال «ما العلاقة بين دبي وآل بوشامس؟» يبحث المحرك أيضًا عن الصيغتين Dubai وAl Bu Shamis معًا. وفي سؤال «ما أثر تغيّر المناخ على الزراعة؟» قد ترى في البطاقة كلمة Impact من العنوان. تشير هذه الكلمة إلى سياق محتمل. ارجع إلى النص لمعرفة ما إذا كان المؤلف يثبت الأثر أو ينفيه أو يطرح السؤال فقط.

يفضّل الترتيب وجود كلمات السياق قرب موضوع البحث في الحقل نفسه. في النصوص الممسوحة التي لا تتضمن مواضع الكلمات، يقتصر الدليل على ورود الكلمات في الوحدة المفهرسة نفسها. قد تكون تلك الوحدة صورة أو صفحة أو نص مجلد. قدّم البحث الحرفي بين علامتي اقتباس لإيقاف التوسّع في التسميات، وتحقق من ترتيب الكلمات في الصورة.

## تتبّع موضوعين عبر الزمن في الإصدار 1.20.0

ابدأ بسؤال عن العلاقة بين اسمين، أو استخدم علامة الجمع في البحث داخل النصوص مثل `سلطان بن سالم + رأس الخيمة`. عند تعدد معاني الاسم ضعه بين علامتي اقتباس لحصر صيغ البحث. تقتصر التوسعة على الأسماء المتاحة وقد تفوتها كتابات أخرى.

يفصل العرض بين المقتطف، وعنوان الفهرس، والوصف، ومطابقة الكلمات في فهرس الصفحة. يميّز المحرّك صيغًا محددة للزيارة والسفر والوصول والإقامة واللقاء والتوقيع والميلاد والوفاة. تظهر كذلك إشارات إلى المناصب والمطالبات بالسيادة. لا تكفي الإشارة إلى منصب لتحديد مدته، ولا تثبت المطالبة بالسيادة تحققها. افتح الصورة لفحص صياغة النص وهوية المذكور. لا تضيف هذه الإشارات أصوات تأييد تلقائية.

يرتب العرض مواضع الحدث المطلوب أولًا ثم العبارات الأخرى، ويعرض السنوات الميلادية والهجرية في مجموعتين دون تحويل. يتجاهل السنوات المتعددة والمدى الزمني عند استخراج سنة مفردة. يظل مرشّح فترة البحث متعلقًا بتاريخ المادة.

## الأسماء وقرائن الهوية في الإصدار 1.19.0

عند البحث عن «خور العديد» يسترجع فهرس الصفحات أيضًا الصيغتين Khor al Odaid وKhawr al ‘Udayd. يعود الربط إلى [معرّف المكان 290620](https://www.geonames.org/290620/) وعنوان الصورة ثنائي اللغة في الأرشيف الرقمي للخليج العربي، رقم `NA-NA-0042-00000194`. لا يوسّع المحرّك «العديد» وحدها إلى اسم الخور. يمكن للباحث كتابة `"خور العديد"` لتعطيل التسميات البديلة.

في بحث الأنساب يستعين الفهرس المحلي بتسميات عائلية من جداول مكتبة قطر الرقمية، ومنها `IOR/L/PS/20/C91/3`. يُظهر التحقّق المتقاطع الصيغة التي طابقت كل شاهد. يحتاج إثبات القرابة إلى مراجعة النص والسياق وتقييم استقلال المصادر. وقد تشير عدة مجلدات إلى مؤلف واحد.

# How to reproduce the page model

The research view uses same-origin index shards. The main catalogue shares the question parser and name data and can query enabled external providers. The main catalogue uses a separate context ranking step. It never applies latent page scores to the entire catalogue.

### Reviewing two topics in 1.20.0

The two-topic panel checks each original catalogue field and each excerpt separately. Page postings can establish a shared page. Only a phrase from the same sentence can supply relationship wording. The panel displays that wording unchanged, flags possible negation or uncertainty and keeps the record date separate. It sorts requested event types first, then other cues and co-mentions. Each group orders contextual years within each calendar. A single labelled date provides context only. Unmarked years before 1500 and sentences containing several candidate years stay undated. Text filters work on a bounded set of patterns, so distant mentions, other languages, noisy OCR and long passages may be missed. Review the source before inferring any relationship.

Run `node check-question-intent.mjs`, `node check-archival-headings.mjs` and `node check-historical-links.mjs`. With the built application running, `APP_URL=http://localhost:4432 node check-historical-links-ui.mjs` exercises the five interfaces, mobile layout, reference dates, filters and report export.

### Place and family names in 1.19.0

Run `python3 index_world_places.py /path/to/geonames` with the four matching files listed in the script. The [26 December 2026 snapshot](../public/indices/world-places/about.json) adapts [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The supplement covers 82,427 named features in 133 countries and territories. Selection favours entries with Arabic script or many alternatives. Coverage is uneven.

The supplement keeps complete multiword names for selected feature types. It removes keys shared with existing entries or other candidates in both lookup directions. At least two remaining forms and one language label are required. The primary spelling and reviewed untagged alternatives can supplement language labels. The bilingual AGDA title above corroborates the untagged form Khor al Odaid. Run `python3 -m unittest test_world_places` and `node check-feature-names.mjs` to test collisions, reversible lookups, page IDs, literal queries and shared authorship.

The local family catalogue matches curated headings in titles and summaries. The comparison treats these as search spellings. Only separate authority evidence or a researcher's explicit grouping can link names for review. Run `node check-genealogy.mjs` and, with the built app running, `APP_URL=http://localhost:4432 node check-cross-check-ui.mjs` to check the expanded page list and its export.

- Run `node check-intent.mjs`, `node check-question-intent.mjs` and `node check-context-ranking.mjs` to test the shared vocabulary, question parsing, phrase boundaries and page isolation. The catalogue uses proximity within one title, alternate title, excerpt or summary. The strongest bonus requires every topic within eight tokens of the cue. The wider window extends to 24 tokens on either side. Only distinct additional cues contribute. Exact titles, evidence classes and explicit user sorting take precedence.
- `npm run build` runs [build-context.mjs](../build-context.mjs) on the bundled OCR postings. Each of 13 compressed profiles maps a volume identifier and scan position to words observed in that unit. A profile is requested only for a recognized intent with local scan matches. It is optional. Missing context never removes a match. These postings do not establish word order, proximity or a causal claim.

- Rebuild the extended name index using `python3 index_name_authority.py /path/to/cache`. The [snapshot notes](../public/indices/name-authority/about.json) describe the Wikidata seed, languages and historical claim criteria. An explicit archival cross-reference in [name-authority.js](../name-authority.js) links attestations to the original scans.
- With the [pilot postings](../pilot_index.py) present, run `OPENBLAS_NUM_THREADS=3 OMP_NUM_THREADS=3 python3 semantic_index.py` using NumPy, SciPy and scikit-learn. An optional `--cache /tmp/earchive-lsa.npz` reuses the decomposition of a particular pilot snapshot. Delete that cache when changing training parameters. The application needs no Python packages at runtime.
- The training matrix contains 163,641 alphabetic terms appearing on 10 to 32,000 distinct pages. Weight binary occurrences by inverse document frequency and L2-normalize each page. Randomized truncated SVD uses 80 factors and seed 41. Term and page vectors share the square roots of singular values. Each normalized vector is quantized to signed bytes.
- Thirteen intent profiles use the [multilingual seed vocabulary](../semantic-concepts.json). Ridge regression projects log counts of distinct cues onto the latent page factors. Its prediction and observed words adjust the lexical ranking. The Gulf supplement uses only its visible excerpts for context. Model load failures leave the lexical results available.
- The optional exploration panel compares complete, IDF-weighted spellings with page vectors. It downweights poorly supported variants and highly concentrated vectors. Every subject needs a projectable spelling. Take the best spelling per subject and the minimum across subjects, with a 0.48 cutoff before the intent adjustment. With three or more in-scope matching pages, the engine adds a bounded bonus for similarity to their combined direction after discounting the mean direction of candidate pages. Candidates have already passed the cutoff for each topic. Retain one page per volume, up to six, excluding verified matches. Scores are relative and cannot be interpreted as probabilities.
- Use `node check-semantic.mjs` for posting, ranking and scope checks. Run `APP_URL=http://127.0.0.1:4190 node check-semantic-ui.mjs` against a production build to check privacy, exact searches, suggestions, failure recovery, sharing and guide links.

The sample and its model are versioned together. Updating the rolling full-text or coordinate branch does not change these vectors or add records to daily acquisition totals.

## Evaluation in 1.11.0

Run `node benchmark-semantic.mjs` from the repository root. Supply a path to a second checkout’s `semantic-search.js` as an optional argument to compare both rankers on identical plans and the same data. The 27 queries cover Arabic and English, including multiple subjects. In each list of lexical results the benchmark hides every second page from the suggestion step. It measures how many of those hidden pages reappear among the suggestions. The index and the underlying vectors stay fixed.

On the 100,000-page snapshot `1-42b2ff8366d8c3f0`, 1.11.0 recovered 45 hidden pages in 155 suggestion slots across 19 queries. The 1.10.0 ranker at `43bd34e5` recovered 36 in 155 slots across 17 queries. Other suggestions may still be relevant. This test cannot estimate human relevance judgments or end-to-end public response times.
