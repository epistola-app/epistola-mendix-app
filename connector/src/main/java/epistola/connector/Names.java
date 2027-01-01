package epistola.connector;

import java.util.Locale;

/** Names of fields and entities, as people read them and as we compare them. */
public final class Names {

    private Names() {}

    /** {@code policyNumber} and {@code Policy_Number} become "Policy number". */
    public static String inWords(String name) {
        String words = name.replaceAll("[_\\-\\s]+", " ")
                .replaceAll("(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ")
                .strip();
        StringBuilder result = new StringBuilder();
        for (String word : words.split(" ")) {
            boolean abbreviation = word.length() > 1 && word.equals(word.toUpperCase(Locale.ROOT));
            result.append(result.isEmpty() ? "" : " ").append(abbreviation ? word : word.toLowerCase(Locale.ROOT));
        }
        return result.isEmpty() ? name : Character.toUpperCase(result.charAt(0)) + result.substring(1);
    }

    /** The same for {@code policyNumber}, {@code Policy_Number} and {@code policy number}. */
    static String key(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    /** As {@link #key}, and the same for one and for many: {@code claims} and {@code Claim}. */
    static String singular(String name) {
        String key = key(name);
        return key.length() > 3 && key.endsWith("s") ? key.substring(0, key.length() - 1) : key;
    }
}
