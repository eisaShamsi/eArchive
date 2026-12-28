import arabic from "./arabic.json" with { type: "json" };
import gulf from "./gulf.json" with { type: "json" };
import qdl from "./qdl.json" with { type: "json" };

export default [...qdl, ...arabic, ...gulf];
