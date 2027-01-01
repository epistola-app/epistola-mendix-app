package epistola.connector;

import epistola.connector.SourceEntity.Association;
import epistola.connector.SourceEntity.Attribute;
import epistola.connector.SourceEntity.Kind;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/** What an app can put in a letter about one of its objects: its own attributes, and those of the objects around it. */
public final class SourceFields {

    /** From a policy to its customer, and on to the company of that customer. */
    private static final int FURTHEST = 2;

    /**
     * @param path how to get there: {@code Policy.Policy_Customer/Policy.Customer/Policy.Customer.FullName}
     * @param label how people read it: "Customer › Full name"
     * @param kind null for a list; the paths of what is in the list start with that of the list
     * @param names the name of each step, to compare with those in a template
     */
    public record Source(String path, String label, Kind kind, List<String> names) {
        public boolean isList() {
            return kind == null;
        }
    }

    private final List<Source> found = new ArrayList<>();

    private SourceFields() {}

    public static List<Source> of(SourceEntity subject) {
        SourceFields fields = new SourceFields();
        fields.entity(subject, "", "", List.of(), null, 0);
        return List.copyOf(fields.found);
    }

    private void entity(
            SourceEntity entity, String path, String label, List<String> names, String cameBy, int distance) {
        for (Attribute attribute : entity.attributes()) {
            found.add(new Source(
                    path + entity.name() + "." + attribute.name(),
                    label + Names.inWords(attribute.name()),
                    attribute.kind(),
                    with(names, attribute.name())));
        }
        if (distance == FURTHEST) {
            return;
        }
        for (Association association : entity.associations()) {
            // Not straight back to where we came from. And only the lists of the subject itself: those of the objects
            // around
            // it would offer all policies of a customer in a letter about one of them.
            if (association.name().equals(cameBy) || association.many() && distance > 0) {
                continue;
            }
            String step = path + association.name() + "/" + association.other().name();
            String name = nameOf(association, entity);
            String caption = label + Names.inWords(name);
            List<String> steps = with(names, name);
            if (association.many()) {
                found.add(new Source(step, caption + " (list)", null, steps));
            }
            entity(association.other(), step + "/", caption + " › ", steps, association.name(), distance + 1);
        }
    }

    /**
     * The name of the entity, such as Customer. When two associations lead to the same entity, that of the association
     * tells them apart: {@code Policy_Broker} is the broker. The same for one of its own kind: {@code Policy_Replaces} is
     * not just a policy.
     */
    private static String nameOf(Association association, SourceEntity from) {
        String entity = last(association.other().name());
        boolean unique = from.associations().stream()
                        .filter(each ->
                                each.other().name().equals(association.other().name()))
                        .count()
                == 1;
        if (unique && !association.other().name().equals(from.name())) {
            return entity;
        }
        String own = last(from.name());
        String rest = Arrays.stream(last(association.name()).split("_"))
                .filter(part -> !part.equals(own) && !part.isEmpty())
                .collect(Collectors.joining("_"));
        return rest.isEmpty() ? entity : rest;
    }

    private static String last(String qualifiedName) {
        return qualifiedName.substring(qualifiedName.lastIndexOf('.') + 1);
    }

    private static List<String> with(List<String> names, String name) {
        List<String> result = new ArrayList<>(names);
        result.add(name);
        return List.copyOf(result);
    }
}
