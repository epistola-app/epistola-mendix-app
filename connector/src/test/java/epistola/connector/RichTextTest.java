package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class RichTextTest {

    /** The content of the document as JSON, with single quotes to keep the tests readable. */
    private static String convert(String html) throws JsonProcessingException {
        return new ObjectMapper()
                .writeValueAsString(RichText.fromHtml(html).get("content"))
                .replace('"', '\'');
    }

    @Test
    void keepsParagraphsMarksAndEntities() throws JsonProcessingException {
        assertEquals(
                "[{'type':'paragraph','content':[{'type':'text','text':'Café '},"
                        + "{'type':'text','text':'& co','marks':[{'type':'strong'}]}]},"
                        + "{'type':'paragraph','content':[{'type':'text','text':'Second'}]}]",
                convert("<p>Caf&eacute; <b>&amp; co</b></p>\n<div>Second<br></div>"));
    }

    @Test
    void keepsNestedLists() throws JsonProcessingException {
        String nested = "{'type':'ordered_list','content':[{'type':'list_item','content':"
                + "[{'type':'paragraph','content':[{'type':'text','text':'Two'}]}]}]}";
        assertEquals(
                "[{'type':'bullet_list','content':[{'type':'list_item','content':"
                        + "[{'type':'paragraph','content':[{'type':'text','text':'One'}]}," + nested + "]}]}]",
                convert("<ul> <li>One <ol><li>Two</li></ol></li> </ul>"));
    }

    private static String item(String text) {
        return "{'type':'list_item','content':[{'type':'paragraph','content':[{'type':'text','text':'" + text
                + "'}]}]}";
    }

    @Test
    void keepsTheNumbersOfAList() throws JsonProcessingException {
        assertEquals(
                "[{'type':'ordered_list','content':[" + item("a") + "," + item("b") + "],'attrs':{'order':5}},"
                        + "{'type':'ordered_list','content':[" + item("c") + "," + item("d")
                        + "],'attrs':{'order':9}}]",
                convert("<ol start=5><li>a</li><li value=6>b</li><li value=9>c</li><li>d</li></ol>"));
        assertEquals("[{'type':'ordered_list','content':[" + item("a") + "]}]", convert("<ol start=x><li>a</li></ol>"));
        assertEquals("[{'type':'bullet_list','content':[" + item("a") + "]}]", convert("<ul><li value=4>a</li></ul>"));
    }

    @Test
    void keepsSafeLinksOnly() throws JsonProcessingException {
        assertEquals(
                "[{'type':'paragraph','content':[{'type':'text','text':'site',"
                        + "'marks':[{'type':'link','attrs':{'href':'https://example.com'}}]},{'type':'text','text':'bad'}]}]",
                convert(
                        "<a href='https://example.com'>site</a><a href='javascript:alert(1)'>bad</a><script>x</script>"));
    }

    @Test
    void acceptsPlainAndEmptyText() throws JsonProcessingException {
        assertEquals("[{'type':'paragraph','content':[{'type':'text','text':'a < b'}]}]", convert("a &lt; b"));
        assertEquals("[]", convert("<p>  </p>"));
    }
}
