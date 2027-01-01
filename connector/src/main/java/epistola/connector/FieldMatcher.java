package epistola.connector;

import epistola.connector.DataContract.Field;
import epistola.connector.DataContract.Type;
import epistola.connector.SourceEntity.Kind;
import epistola.connector.SourceFields.Source;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/**
 * Finds the source of a field by its name. It is careful: a field without a source is asked for, but one with the wrong
 * source puts the data of somebody else in a letter. So when two sources fit, it takes none.
 */
public final class FieldMatcher {

    private final String subject;
    private final List<Source> sources;
    private final Map<String, Source> matches = new LinkedHashMap<>();

    private FieldMatcher(String subject, List<Source> sources) {
        this.subject = Names.singular(subject.substring(subject.lastIndexOf('.') + 1));
        this.sources = sources;
    }

    /**
     * @param subject the full name of the entity that the letter is about
     * @param sources what that entity offers, from {@link SourceFields}
     * @param given the sources that fields have already, by path; they stay
     * @return the source per path of a field, for the fields that have one
     */
    public static Map<String, Source> match(
            List<Field> fields, String subject, List<Source> sources, Map<String, Source> given) {
        FieldMatcher matcher = new FieldMatcher(subject, sources);
        matcher.matches.putAll(given);
        for (Field field : fields) { // A list comes before the fields in it.
            if (!given.containsKey(field.path())) {
                matcher.find(field);
            }
        }
        return Map.copyOf(matcher.matches);
    }

    /** The path of the list that a field is in, or null. */
    public static String listOf(String field) {
        int each = field.lastIndexOf("/" + DataContract.EACH + "/");
        return each < 0 ? null : field.substring(0, each);
    }

    /**
     * What can fill a field.
     *
     * @param list the source of the list that the field is in, or null when it is in none
     */
    public static List<Source> choices(Type field, List<Source> sources, Source list) {
        FieldMatcher matcher = new FieldMatcher("", sources);
        return sources.stream()
                .filter(source -> fits(field, source.kind()) && matcher.isIn(source, list))
                .toList();
    }

    private void find(Field field) {
        List<String> names = DataContract.names(field.path());
        String list = listOf(field.path());
        Source within = list == null ? null : matches.get(list);
        if (list != null && within == null) {
            return; // Nothing fills the list, so there are no items to fill.
        }
        names = names.subList(names.lastIndexOf(DataContract.EACH) + 1, names.size()).stream()
                .map(DataContract::decoded)
                .toList();
        List<Source> candidates = choices(field.type(), sources, within);
        int skip = within == null ? 0 : within.names().size();

        String whole = key(names, field.type());
        List<Predicate<Source>> tests = new ArrayList<>();
        tests.add(source -> key(rest(source, skip), field.type()).equals(whole));
        if (within == null) { // policy/policyNumber, for a letter about a policy
            tests.add(source -> (subject + key(source.names(), field.type())).equals(whole));
        }
        if (names.size() == 1) { // city, when only the customer has one
            tests.add(source ->
                    key(List.of(source.names().getLast()), field.type()).equals(whole));
        }
        for (Predicate<Source> test : tests) {
            List<Source> found = candidates.stream().filter(test).toList();
            if (found.size() == 1) {
                matches.put(field.path(), found.getFirst());
            }
            if (!found.isEmpty()) {
                return; // With more than one, a weaker test would only hide that we do not know.
            }
        }
    }

    private static List<String> rest(Source source, int skip) {
        return source.names().subList(skip, source.names().size());
    }

    private static String key(List<String> names, Type type) {
        StringBuilder result = new StringBuilder();
        for (int i = 0; i < names.size(); i++) {
            boolean last = i == names.size() - 1;
            result.append(last && type != Type.LIST ? Names.key(names.get(i)) : Names.singular(names.get(i)));
        }
        return result.toString();
    }

    /** Whether a source is one of the items of a list; outside a list, whether it is in no list. */
    private boolean isIn(Source source, Source list) {
        if (list != null) {
            return !source.isList() && source.path().startsWith(list.path() + "/");
        }
        return sources.stream().noneMatch(each -> each.isList() && source.path().startsWith(each.path() + "/"));
    }

    /** Whether a field of a template can show this; a source without a kind is a list. */
    public static boolean fits(Type field, Kind source) {
        return switch (field) {
            case TEXT -> source == Kind.TEXT || source == Kind.ENUMERATION || source == Kind.INTEGER;
            case INTEGER -> source == Kind.INTEGER;
            case NUMBER -> source == Kind.INTEGER || source == Kind.DECIMAL;
            case BOOLEAN -> source == Kind.BOOLEAN;
            case DATE, DATE_TIME -> source == Kind.DATE_TIME;
            case LIST -> source == null;
            case OTHER -> false;
        };
    }
}
