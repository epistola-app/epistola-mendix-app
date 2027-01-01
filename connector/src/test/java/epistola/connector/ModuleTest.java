package epistola.connector;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** The connector goes into the module as source, and the module names the libraries for it. */
class ModuleTest {

    private static final Pattern LIBRARY =
            Pattern.compile("\\(groupId \"([^\"]+)\"\\) \\(artifactId \"([^\"]+)\"\\) \\(version \"([^\"]+)\"\\)");

    @Test
    void hasTheVersionOfTheConnector() throws IOException {
        String module = Files.readString(Path.of("../module/module.scm"));
        assertTrue(module.contains("(with settings 'version \"" + System.getProperty("version") + "\")"));
    }

    @Test
    void namesTheLibrariesThatTheConnectorIsTestedWith() throws IOException {
        List<String> inModule = LIBRARY.matcher(Files.readString(Path.of("../module/module.scm")))
                .results()
                .map(library -> library.group(1) + ":" + library.group(2) + ":" + library.group(3))
                .sorted()
                .toList();
        List<String> tested = List.of(System.getProperty("libraries").split(" "));
        assertEquals(tested.stream().sorted().toList(), inModule);
    }
}
