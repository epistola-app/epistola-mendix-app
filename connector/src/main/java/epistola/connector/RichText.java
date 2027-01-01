package epistola.connector;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;

/**
 * Turns HTML into Epistola's rich text (richtext-block-v1): paragraphs, lists, line breaks and simple marks. Colours,
 * tables and images are not in that format; the text in a table is kept, each row as a paragraph.
 */
final class RichText {

    private final List<Object> blocks = new ArrayList<>();
    private List<Object> line = new ArrayList<>();

    private RichText() {}

    static Map<String, Object> fromHtml(String html) {
        return node("doc", "content", blocksOf(Jsoup.parseBodyFragment(html).body()));
    }

    private static List<Object> blocksOf(Element element) {
        RichText text = new RichText();
        text.children(element, List.of());
        text.endLine();
        return text.blocks;
    }

    private void children(Element element, List<Object> marks) {
        for (Node child : element.childNodes()) {
            if (child instanceof TextNode text) {
                text(text.getWholeText(), marks);
            } else if (child instanceof Element nested) {
                element(nested, marks);
            }
        }
    }

    private void element(Element element, List<Object> marks) {
        switch (element.normalName()) {
            case "script", "style", "img" -> {}
            case "br" -> line.add(Map.of("type", "hard_break"));
            case "ul", "ol" -> list(element);
            case "b", "strong" -> children(element, with(marks, Map.of("type", "strong")));
            case "i", "em" -> children(element, with(marks, Map.of("type", "em")));
            case "u" -> children(element, with(marks, Map.of("type", "underline")));
            case "s", "strike", "del" -> children(element, with(marks, Map.of("type", "strikethrough")));
            case "sub" -> children(element, with(marks, Map.of("type", "subscript")));
            case "sup" -> children(element, with(marks, Map.of("type", "superscript")));
            case "a" -> {
                String href = element.attr("href");
                boolean safe = href.matches("(?i)(https?|mailto|tel):.+");
                children(element, safe ? with(marks, node("link", "attrs", Map.of("href", href))) : marks);
            }
            case "h1", "h2", "h3", "h4", "h5", "h6" -> {
                endLine();
                children(element, with(marks, Map.of("type", "strong")));
                endLine();
            }
            case "td", "th" -> {
                children(element, marks);
                text(" ", marks);
            }
            default -> {
                if (element.isBlock()) {
                    endLine();
                }
                children(element, marks);
                if (element.isBlock()) {
                    endLine();
                }
            }
        }
    }

    private void list(Element list) {
        endLine();
        boolean numbered = list.normalName().equals("ol");
        int first = number(list, "start", 1);
        List<Object> items = new ArrayList<>();
        for (Element item : list.children()) {
            int next = first + items.size();
            int own = number(item, "value", next);
            if (numbered && own != next) { // Epistola counts on within a list, so this starts another.
                endList(items, true, first);
                items = new ArrayList<>();
                first = own;
            }
            List<Object> content = blocksOf(item);
            if (content.isEmpty()
                    || !((Map<?, ?>) content.getFirst()).get("type").equals("paragraph")) {
                content.addFirst(Map.of("type", "paragraph")); // An item has to start with a paragraph.
            }
            items.add(node("list_item", "content", content));
        }
        endList(items, numbered, first);
    }

    private void endList(List<Object> items, boolean numbered, int first) {
        if (items.isEmpty()) {
            return;
        }
        Map<String, Object> list = node(numbered ? "ordered_list" : "bullet_list", "content", items);
        if (numbered && first != 1) {
            list.put("attrs", Map.of("order", first));
        }
        blocks.add(list);
    }

    private static int number(Element element, String attribute, int otherwise) {
        String value = element.attr(attribute).strip();
        return value.matches("-?\\d{1,6}") ? Integer.parseInt(value) : otherwise;
    }

    /** Collapses white space the way a browser does. */
    private void text(String raw, List<Object> marks) {
        String text = raw.replaceAll("[ \\t\\r\\n\\f]+", " ");
        if (text.startsWith(" ") && !followsText()) {
            text = text.substring(1);
        }
        if (text.isEmpty()) {
            return;
        }
        Map<String, Object> node = node("text", "text", text);
        if (!marks.isEmpty()) {
            node.put("marks", marks);
        }
        line.add(node);
    }

    private boolean followsText() {
        return !line.isEmpty()
                && line.getLast() instanceof Map<?, ?> last
                && last.get("text") instanceof String text
                && !text.endsWith(" ");
    }

    private void endLine() {
        while (!line.isEmpty() && line.getLast() instanceof Map<?, ?> last && isBlank(last)) {
            line.removeLast();
        }
        if (line.isEmpty()) {
            return;
        }
        if (line.getLast() instanceof Map<?, ?> last && last.get("text") instanceof String text) {
            Map<String, Object> trimmed = node("text", "text", text.stripTrailing());
            if (last.containsKey("marks")) {
                trimmed.put("marks", last.get("marks"));
            }
            line.set(line.size() - 1, trimmed);
        }
        blocks.add(node("paragraph", "content", line));
        line = new ArrayList<>();
    }

    private static boolean isBlank(Map<?, ?> inline) {
        return inline.get("type").equals("hard_break") || " ".equals(inline.get("text"));
    }

    private static List<Object> with(List<Object> marks, Map<String, Object> mark) {
        if (marks.contains(mark)) {
            return marks;
        }
        List<Object> result = new ArrayList<>(marks);
        result.add(mark);
        return result;
    }

    private static Map<String, Object> node(String type, String key, Object value) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("type", type);
        node.put(key, value);
        return node;
    }
}
