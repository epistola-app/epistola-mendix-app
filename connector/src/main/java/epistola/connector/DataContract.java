package epistola.connector;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** The fields that a template asks for, out of its data contract, which is a JSON Schema. */
public final class DataContract {

    /** Stands for each item of a list, in the path of a field: {@code claims/*}{@code /number}. */
    public static final String EACH = "*";

    /** Deeper than this nobody fills in by hand, and a schema that refers to itself has no end. */
    private static final int DEEPEST = 6;

    public enum Type {
        TEXT,
        INTEGER,
        NUMBER,
        BOOLEAN,
        DATE,
        DATE_TIME,
        /** A list of objects; the fields of an item follow it. */
        LIST,
        /** What this module cannot fill, such as formatted text. Epistola's form can still ask for it. */
        OTHER
    }

    /**
     * @param path its name, after the names of the groups and lists that it is in, with a slash between them
     * @param required whether no document can do without it
     * @param within the group or list that may be left out, but that needs this field once it is there; else null
     */
    public record Field(String path, String label, Type type, boolean required, String within) {}

    private final Map<String, Object> root;
    private final List<Field> fields = new ArrayList<>();

    private DataContract(Map<String, Object> schema) {
        this.root = schema;
    }

    /** All fields, in the order of the schema. A group is not a field itself: its fields carry its name. */
    public static List<Field> fields(Map<String, Object> schema) {
        DataContract contract = new DataContract(schema);
        contract.object(contract.resolve(schema), "", "", null, 0);
        return List.copyOf(contract.fields);
    }

    /**
     * The fields that a document cannot do without, now that some have a source: also those in a group that could have been
     * left out, but is there because something else in it has a source.
     *
     * @param filled the paths of the fields that have a source
     */
    public static Set<String> needed(List<Field> fields, Set<String> filled) {
        return fields.stream()
                .filter(field -> field.required()
                        || field.within() != null
                                && filled.stream().anyMatch(path -> (path + "/").startsWith(field.within() + "/")))
                .map(Field::path)
                .collect(Collectors.toUnmodifiableSet());
    }

    /** The names in the path of a field; {@link #decoded} gives each as the schema has it. */
    static List<String> names(String path) {
        return List.of(path.split("/"));
    }

    /** A name can contain what has a meaning in a path. */
    private static String encoded(String name) {
        return name.equals(EACH) ? "~2" : name.replace("~", "~0").replace("/", "~1");
    }

    static String decoded(String name) {
        return name.equals("~2") ? EACH : name.replace("~1", "/").replace("~0", "~");
    }

    /** @param optional the nearest group or list around this that may be left out, or null */
    private void object(Map<String, Object> schema, String path, String label, String optional, int depth) {
        List<?> needed = schema.get("required") instanceof List<?> names ? names : List.of();
        object(schema.get("properties")).forEach((name, definition) -> {
            Map<String, Object> property = resolve(object(definition));
            field(
                    property,
                    path + encoded(name),
                    label + title(property, name),
                    needed.contains(name),
                    optional,
                    depth);
        });
    }

    private void field(
            Map<String, Object> schema, String path, String label, boolean needed, String optional, int depth) {
        String type = type(schema);
        if (depth < DEEPEST && type.equals("object") && schema.containsKey("properties")) {
            object(schema, path + "/", label + " › ", needed ? optional : path, depth + 1);
            return;
        }
        Map<String, Object> items = resolve(object(schema.get("items")));
        boolean list = depth < DEEPEST && type.equals("array") && items.containsKey("properties");
        fields.add(new Field(
                path,
                label,
                list ? Type.LIST : typeOf(type, schema),
                needed && optional == null,
                needed ? optional : null));
        if (list) { // It can be empty.
            object(items, path + "/" + EACH + "/", label + " › ", path, depth + 1);
        }
    }

    private static Type typeOf(String type, Map<String, Object> schema) {
        return switch (type) {
            case "string" ->
                switch (String.valueOf(schema.get("format"))) {
                    case "date" -> Type.DATE;
                    case "date-time" -> Type.DATE_TIME;
                    default -> Type.TEXT;
                };
            case "integer" -> Type.INTEGER;
            case "number" -> Type.NUMBER;
            case "boolean" -> Type.BOOLEAN;
            default -> Type.OTHER;
        };
    }

    /** The type, also when the field may be null as well; empty when there is more than one. */
    private static String type(Map<String, Object> schema) {
        if (schema.get("type") instanceof List<?> types) {
            List<?> real = types.stream().filter(type -> !"null".equals(type)).toList();
            return real.size() == 1 ? real.getFirst().toString() : "";
        }
        return schema.get("type") instanceof String type ? type : "";
    }

    /** Follows a reference to another part of this schema. What stands beside the reference goes first. */
    private Map<String, Object> resolve(Map<String, Object> schema) {
        Map<String, Object> result = schema;
        for (int i = 0; i < DEEPEST && result.get("$ref") instanceof String reference; i++) {
            if (!reference.startsWith("#/")) {
                return result; // Such as Epistola's formatted text: no type that we know.
            }
            Map<String, Object> target = root;
            for (String step : reference.substring(2).split("/")) {
                target = object(target.get(step.replace("~1", "/").replace("~0", "~")));
            }
            Map<String, Object> merged = new LinkedHashMap<>(target);
            result.forEach((key, value) -> {
                if (!key.equals("$ref")) {
                    merged.put(key, value);
                }
            });
            result = merged;
        }
        return result;
    }

    private static String title(Map<String, Object> schema, String name) {
        return schema.get("title") instanceof String title && !title.isBlank() ? title : Names.inWords(name);
    }

    @SuppressWarnings("unchecked") // The keys of a JSON object are always text.
    private static Map<String, Object> object(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }
}
