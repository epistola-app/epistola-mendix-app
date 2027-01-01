package epistola.connector;

import epistola.connector.DataContract.Type;
import epistola.connector.SourceEntity.Kind;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Collects the data of a letter from the app, following the links that an administrator made. */
public final class LetterData {

    /**
     * @param field the path in the data contract, as in {@link DataContract.Field}
     * @param source the path in the app, as in {@link SourceFields.Source}
     * @param kind null for a list
     */
    public record Link(String field, Type type, String source, Kind kind) {}

    private final List<Link> links;
    private final String language;
    private final ZoneId zone;

    private LetterData(List<Link> links, String language, ZoneId zone) {
        this.links = links;
        this.language = language;
        this.zone = zone;
    }

    /**
     * @param subject the object that the letter is about
     * @param zone the time zone in which the user sees dates
     * @return only what the app knows: a field without a value is left out, so that Epistola can ask for it
     */
    public static Map<String, Object> collect(List<Link> links, SourceObject subject, String language, ZoneId zone) {
        return new LetterData(links, language, zone).object("", "", subject);
    }

    /** One object: the subject, or an item of a list. Both prefixes are empty, or end with a slash. */
    private Map<String, Object> object(String fields, String sources, SourceObject object) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (Link link : links) {
            if (!link.field().startsWith(fields)) {
                continue;
            }
            List<String> names = DataContract.names(link.field().substring(fields.length()));
            if (names.contains(DataContract.EACH)) {
                continue; // It belongs to the items of a list, which fills it itself.
            }
            if (!link.source().startsWith(sources)) {
                throw new IllegalArgumentException("The field " + link.field()
                        + " is in a list, but gets its data from " + link.source() + ", which is not.");
            }
            Object value = value(link, link.source().substring(sources.length()), object);
            if (value != null) {
                put(result, names, value);
            }
        }
        return result;
    }

    private Object value(Link link, String path, SourceObject object) {
        List<String> steps = List.of(path.split("/"));
        List<? extends SourceObject> found = List.of(object);
        for (int i = 0; i + 1 < steps.size(); i += 2) { // an association, and the entity at its other end
            String association = steps.get(i);
            String entity = steps.get(i + 1);
            if (i + 2 < steps.size() && found.size() > 1) {
                throw new IllegalArgumentException(link.source() + " leads to more than one object.");
            }
            found = found.isEmpty() ? found : found.getFirst().associated(association, entity);
        }
        if (link.type() == Type.LIST) {
            List<Object> items = new ArrayList<>();
            for (SourceObject item : found) {
                items.add(object(link.field() + "/" + DataContract.EACH + "/", link.source() + "/", item));
            }
            return items;
        }
        if (found.size() > 1) {
            throw new IllegalArgumentException(link.source() + " leads to more than one object.");
        }
        return found.isEmpty() ? null : value(link, steps, found.getFirst());
    }

    private Object value(Link link, List<String> steps, SourceObject object) {
        String attribute = steps.getLast();
        Object value = object.attribute(attribute);
        if (value == null || value.toString().isBlank()) {
            return null;
        }
        return switch (link.type()) {
            case TEXT -> link.kind() == Kind.ENUMERATION ? object.caption(attribute, language) : value.toString();
            case DATE -> DataAssembler.localTime(object, attribute, zone).substring(0, "2027-01-04".length());
            case DATE_TIME -> DataAssembler.localTime(object, attribute, zone);
            case INTEGER, NUMBER, BOOLEAN -> value;
            case LIST, OTHER -> throw new IllegalArgumentException("Nothing can fill the field " + link.field() + ".");
        };
    }

    @SuppressWarnings("unchecked") // Only this method makes the groups.
    private static void put(Map<String, Object> result, List<String> names, Object value) {
        Map<String, Object> group = result;
        for (String name : names.subList(0, names.size() - 1)) {
            group = (Map<String, Object>)
                    group.computeIfAbsent(DataContract.decoded(name), key -> new LinkedHashMap<>());
        }
        group.put(DataContract.decoded(names.getLast()), value);
    }
}
