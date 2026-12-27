// Extract what a question asks about separately from the angle to rank.
// Match only whole question phrases at the edges. Fold the cues, but cut
// from the original string so names retain diacritics and quoted text.
import { fold } from "./search-intent.js";

const heads = [
  [
    "comparison",
    /^(?:ما (?:هو )?الفرق بين|قارن(?: بين)?|مقارنه بين|(?:what (?:is|are) (?:the )?)?differences? between) /,
    /^(?:compare|comparer|comparar|vergleiche) /,
  ],
  [
    "population",
    /^(?:كم (?:يبلغ )?(?:عدد|تعداد) (?:سكان|افراد|ابناء)|عدد سكان|تعداد سكان|population (?:of|de)) /,
    /^(?:how many people live in|poblacion de|einwohnerzahl von) /,
  ],
  [
    "origin",
    /^(?:من اين (?:جاءت?|اتي|اتت|ينحدر|تنحدر|ينحدرون|تعود اصول)|اين (?:نشات?|بدات?|تاسست?)) /,
    /^(?:(?:ما )?(?:ال)?(?:اصل|اصول|نسب|منشا|نشاه|بدايات)|الي اين يرجع نسب|الي من (?:يرجع|يعود) نسب) /,
    /^(?:origins? of|ancestry of|(?:l_)?origine (?:de|du|des)|origen de|origem de|ursprung von) /,
    /^(?:woher (?:kommt|stammt)) /,
  ],
  [
    "geography",
    /^(?:اين (?:كانت? |هي |هو )?(?:تقع|يقع|يسكن|تسكن|سكنت?|يعيش|تعيش|عاشت?|يقطن|تقطن|تنتشر|ينتشر|انتشرت?|توجد|يوجد|تتواجد|يتواجد|تستوطن|استوطنت?|موطن|موقع)) /,
    /^(?:في اي (?:منطقه|بلد|دوله|مكان) (?:تقع|يقع|تعيش|تنتشر|يسكن|تسكن|توجد|يوجد)|(?:ما |اين )?(?:مناطق (?:انتشار|وجود|سكن)|موطن|ديار|جغرافيا|موقع|التوزيع الجغرافي)) /,
    /^(?:اين (?:كانت?|هي|هو)|where (?:does|do|did|is|are|was|were)|(?:location|geography|distribution) of) /,
    /^(?:ou (?:est|sont|se trouve|se trouvent|vit|vivent|habitent)|donde (?:esta|estan|se encuentra|viven|vive)) /,
    /^(?:onde (?:fica|esta|vivem)|wo (?:liegt|liegen|lebt|leben|befindet sich|ist)) /,
  ],
  [
    "chronology",
    /^(?:متي (?:تاسست?|نشات?|بدات?|انتهت?|بنيت?|وقعت?|ظهرت?|ولدت?|توفيت?|كانت?)|في اي (?:عام|سنه) (?:تاسست?|نشات?|بدات?|وقعت?)) /,
    /^(?:when (?:was|were|did|does|is)|date of|quand (?:est|a ete)|cuando (?:fue|se fundo)) /,
    /^(?:wann wurde) /,
  ],
  [
    "causes",
    /^(?:(?:ما (?:هي )?)?(?:اهم )?العوامل التي (?:ادت|تودي) الي|what factors (?:led to|caused)) /,
    /^(?:لماذا (?:حدثت?|وقعت?|حصلت?|بدات?|نشات?|ظهرت?|اندلعت?|تراجعت?|انهارت?)|(?:ما )?(?:ال)?(?:اسباب|سبب|دوافع)) /,
    /^(?:ما الذي (?:ادي الي|سبب)|what (?:caused|led to|explains)|why (?:did|do|does|is|was|were|are)) /,
    /^(?:(?:causes?|reasons?) (?:of|for|de|du)|causas de|ursachen (?:von|der)|pourquoi) /,
    /^(?:por que) /,
  ],
  [
    "effects",
    /^(?:كيف (?:ساهمت?|اسهمت?)|ما (?:كان |هو )?(?:اثر|تاثير)|what (?:is|was) the influence of) /,
    /^(?:كيف (?:اثرت?|يوثر|توثر|انعكست?)|ما اثار|اثار (?=.+ علي )|(?:ما )?(?:ال)?(?:اثر|تاثير|تاثيرات|نتايج|تداعيات|عواقب|انعكاسات)) /,
    /^(?:(?:effects?|impacts?|consequences?) (?:of|de|du|des)|(?:consecuencias|efectos|impacto) de) /,
    /^(?:folgen (?:von|der)) /,
  ],
  [
    "history",
    /^(?:لمحه (?:تاريخيه )?عن|نبذه تاريخيه عن|كيف (?:تطورت?|نشات?|تغيرت?)|(?:ما )?(?:تاريخ|تطور)) /,
    /^(?:(?:history|development|evolution) of|(?:l_histoire|histoire|historia) (?:de|du|des|del)) /,
    /^(?:geschichte (?:von|der|des)) /,
  ],
  [
    "relations",
    /^(?:(?:ما )?دور|role of|ما (?:هي )?(?:الصله|العلاقه) بين|(?:العلاقات|العلاقه|علاقات|الصله) بين) /,
    /^(?:(?:relationship|relations|ties) between|relations entre|relaciones entre|beziehungen zwischen) /,
  ],
  [
    "commerce",
    /^(?:التجاره بين|العلاقات التجاريه بين|التبادل التجاري بين|(?:trade|commerce) (?:between|with|in|entre)) /,
    /^(?:comercio entre|handel zwischen) /,
  ],
  [
    "culture",
    /^(?:(?:ما )?عادات وتقاليد|عادات|تقاليد|ثقافه|تراث|(?:customs|culture|traditions) (?:of|de|du)) /,
    /^(?:cultura de|kultur von) /,
  ],
  [
    "biography",
    /^(?:من (?:هو|هي|كان|كانت)|سيره(?: حياه)?|حياه|who (?:is|was)|(?:biography|life) of) /,
    /^(?:qui (?:est|etait)|biographie de|quien (?:es|fue)|biografia de|wer (?:ist|war)) /,
  ],
  [
    "definition",
    /^(?:ما (?:الذي نعرفه عن|(?:هو )?مفهوم)|ماذا نعرف عن|what (?:is known about|do we know about|is meant by)) /,
    /^(?:(?:ما الذي تقوله|ماذا تقول) (?:الابحاث|الدراسات|المراجع) (?:عن|حول)|what (?:do|does) (?:the )?(?:research|literature|studies) say about) /,
    /^(?:ما (?:هو|هي|معني|تعريف|المقصود ب)|ماذا (?:يعني|تعني)|من هم|عرف|(?:what|who) (?:is|are|was|were)) /,
    /^(?:meaning of|definition (?:of|de)|define|qu_est_ce que|quell?es? (?:est|sont)) /,
    /^(?:cual(?:es)? (?:es|son)|que (?:es|significa)|was (?:ist|bedeutet)|o que e) /,
  ],
];

// Keep identifying words of an institution or landmark (e.g. شركة الهند
// الشرقية, Bank of England). The geographic and name authorities need them.
const kinds = [
  [
    "tribe",
    /^(?:ل?قبيله|ل?عشيره|ل?عايله|ل?اسره|عشاير|قبايل|tribe|tribu|clan|stamm) /,
  ],
  [
    "organization",
    /^(?:شركه|منظمه|جمعيه|وزاره|موسسه|جامعه|بنك|هييه|company|organization|organisation|university|association|bank) /,
  ],
  [
    "person",
    /^(?:الشيخ|الامير|الشاعر|المورخ|الكاتب|الرحاله|الشاعره|الدكتور|السلطان|الملك|poet|historian|sheikh|king|queen) /,
  ],
  [
    "place",
    /^(?:مدينه|دوله|قريه|بلده|قلعه|حصن|اماره|ولايه|جزيره|ميناء|خور|وادي|جبل|city|town|province|village|island|ville|ciudad|stadt) /,
  ],
];

export function questionIntent(text) {
  const original = { subject: text, focus: "", entityType: "" };
  const tokens = Array.from(
    text.matchAll(/"[^"]+"|«[^»]+»|“[^”]+”|\uE000\d+\uE001|\S+/gu),
  );
  if (tokens.length < 2) return original;
  while (tokens.length && /^[؟?!]+$/u.test(tokens.at(-1)[0])) tokens.pop();
  if (tokens.length < 2) return original;
  const keys = tokens.map(([word]) =>
    /^(?:["«“]|\uE000)/u.test(word) ? "#" : fold(word).replaceAll(" ", "_"),
  );
  let start = 0,
    end = keys.length,
    focus = "",
    entityType = "";
  const key = () => keys.slice(start, end).join(" ");
  function take(re) {
    const match = key().match(re);
    if (!match) return false;
    const n = match[0].trim().split(" ").length;
    if (start + n >= end) return false;
    start += n;
    return true;
  }
  // Keep both entities required in a transitive question. Limit rewriting
  // to an unambiguous verb between two non-empty subjects, outside quotes.
  if (/^how (?:do|does|did|has|have|had) /.test(key())) {
    const action = /^h/.test(keys[1])
      ? /^(?:affected|influenced|impacted)$/
      : /^(?:affect|influence|impact)$/;
    const verb = keys.findIndex((k, i) => i > 2 && action.test(k));
    if (
      verb > 2 &&
      verb < end - 1 &&
      !keys.slice(2, verb).some((k) => /^(?:not|never|been)$/.test(k))
    ) {
      const left = text.slice(tokens[2].index, tokens[verb].index).trim();
      const right = text
        .slice(tokens[verb + 1].index)
        .replace(/[?!]+$/u, "")
        .trim();
      return {
        subject: left + " and " + right,
        focus: "effects",
        entityType: "",
      };
    }
  }
  // In Arabic the preposition ب is commonly attached to the noun.
  // Remove just that prefix in an explicit definition question, keeping
  // diacritics, case, and any quote around the subject.
  const meaning = text.match(
    /^\s*(?:ما\s+(?:هو\s+)?المقصود|ماذا\s+نعني)\s+ب[ـ\p{M}]*\s*(.+?)\s*[؟?!]*\s*$/u,
  );
  if (meaning && /[\p{L}\p{N}]/u.test(meaning[1]))
    return { subject: meaning[1], focus: "definition", entityType: "" };
  // Keep uppercase articles in place names (Le Havre, Los Angeles).
  function article() {
    if (/^(?:the|la|le|les|el|los|las|die|der|das)$/.test(tokens[start][0]))
      start += Number(end - start > 1);
  }
  // An introductory question may contain another, more specific cue.
  const lead = take(
    /^(?:ابحث عن|اريد معرفه|اخبرني عن|tell me about|please explain|explain|parlez moi de) /,
  );
  for (let i = 0; i < 2; i++) {
    const match = heads.find(([, ...patterns]) => patterns.some(take));
    if (!match) break;
    focus = match[0];
    if (focus !== "definition") break;
    article();
  }
  if (focus || lead) article();

  if (focus === "causes") take(/^(?:اندلاع|حدوث|نشوب) /);
  if (focus === "definition" && take(/^اثار /)) focus = "effects";
  if (focus === "effects") take(/^(?:ظهور|المترتبه علي) /);
  if (focus === "geography" && end - start > 1) {
    if (/^(?:mentioned|cited|recorded)$/.test(keys[end - 1])) return original;
    if (/^(?:originate|originated)$/.test(keys[end - 1])) {
      focus = "origin";
      end--;
    } else if (end - start > 2 && keys.slice(-2).join(" ") === "come from") {
      focus = "origin";
      end -= 2;
    } else if (
      /^(?:live|lived|reside|settle|located|found|based|situated)$/.test(
        keys[end - 1],
      )
    )
      end--;
  } else if (
    focus === "chronology" ||
    focus === "history" ||
    focus === "causes"
  ) {
    if (
      end - start > 1 &&
      /^(?:founded|built|established|born|die|died|begin|start|end|happen|occur|created|gegrundet)$/.test(
        keys[end - 1],
      )
    )
      end--;
  }
  if (end - start > 1 && /^(?:tribe|clan|tribu|stamm)$/.test(keys[end - 1])) {
    entityType = "tribe";
    end--;
  } else {
    const kind = kinds.find(([, re]) => re.test(key()));
    if (kind) {
      entityType = kind[0];
      if (
        entityType === "tribe" ||
        /^(?:مدينه|قريه|بلده|city of|town of|ville de|ciudad de|stadt) /.test(
          key(),
        )
      ) {
        take(kind[1]);
        take(/^(?:of|de|des|du) /);
      }
    }
  }
  if (focus === "biography" && !entityType) entityType = "person";
  if (focus === "biography" && entityType !== "person") focus = "definition";
  if (!focus && !entityType) return original;
  return {
    subject: text
      .slice(
        tokens[start].index,
        tokens[end - 1].index + tokens[end - 1][0].length,
      )
      .replace(/[؟?!]+$/u, "")
      .trim(),
    focus,
    entityType,
  };
}
