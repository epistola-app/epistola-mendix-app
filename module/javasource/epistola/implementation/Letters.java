package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.core.CoreException;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import epistola.connector.DataContract;
import epistola.connector.DataContract.Field;
import epistola.connector.DataContract.Type;
import epistola.connector.EpistolaDocuments.Catalog;
import epistola.connector.EpistolaDocuments.Template;
import epistola.connector.FieldMatcher;
import epistola.connector.LetterData;
import epistola.connector.LetterData.Link;
import epistola.connector.Names;
import epistola.connector.SourceEntity.Kind;
import epistola.connector.SourceFields.Source;
import epistola.proxies.constants.Constants;
import epistola.proxies.Letter;
import epistola.proxies.LetterField;
import epistola.proxies.Subject;
import epistola.proxies.TemplateOption;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** The letters that administrators made: which template, about what, and where each field gets its data. */
public final class Letters {

    /** In the place of a kind: a list has none. */
    private static final String LIST = "LIST";

    private final IContext context;

    public Letters(IContext context) {
        this.context = context;
    }

    /** What an administrator can choose from: first those of the organization itself. */
    public List<TemplateOption> templates() {
        List<TemplateOption> result = new ArrayList<>();
        for (Template template : Connection.epistola().templates()) {
            TemplateOption option = new TemplateOption(context);
            option.setRegistry(template.catalog().registry());
            option.setNamespace(template.catalog().namespace());
            option.setCatalog(template.catalog().key());
            option.setTemplate(template.key());
            option.setName(template.name());
            option.setDescription(template.description());
            result.add(option);
        }
        result.sort(Comparator.comparing((TemplateOption option) -> !Constants.getNamespace().equals(option.getNamespace()))
                .thenComparing(TemplateOption::getName, String.CASE_INSENSITIVE_ORDER));
        return result;
    }

    /** Stores what the domain model offers, so that an administrator can choose from it. What is gone stays, marked. */
    public static void refreshSubjects() throws CoreException {
        // Two administrators at once would make everything twice. So the next one starts when this one is in the database,
        // which for the transaction of a microflow is later. Between servers, the rule on Subject.Entity refuses the second.
        synchronized (Letters.class) {
            IContext own = Core.createSystemContext();
            own.startTransaction();
            try {
                new Letters(own).storeSubjects();
                own.endTransaction();
            } catch (CoreException | RuntimeException e) {
                own.rollbackTransaction();
                throw e;
            }
        }
    }

    private void storeSubjects() throws CoreException {
        Map<String, Subject> known = new HashMap<>();
        for (Subject subject : Subject.load(context, "")) {
            known.put(subject.getEntity(), subject);
        }
        for (String entity : AppModel.subjects()) {
            if (!known.containsKey(entity)) {
                Subject subject = new Subject(context);
                subject.setEntity(entity);
                subject.setLabel(Names.inWords(entity.substring(entity.indexOf('.') + 1)));
                subject.commit();
                known.put(entity, subject);
            }
        }
        for (Subject subject : known.values()) {
            refreshSources(subject);
        }
        for (Letter letter : Letter.load(context, "")) { // So that the overview says which ones lost their data.
            summarize(letter, fieldsOf(letter));
            letter.commit();
        }
    }

    /** A letter with this template. About what, is clear when there is only one possibility. */
    public Letter create(TemplateOption template) throws CoreException {
        Letter letter = new Letter(context);
        letter.setName(template.getName());
        letter.setDescription(template.getDescription());
        letter.setKey(freeKey(template.getTemplate()));
        letter.setRegistry(template.getRegistry());
        letter.setNamespace(template.getNamespace());
        letter.setCatalog(template.getCatalog());
        letter.setTemplate(template.getTemplate());
        List<Subject> subjects = Subject.load(context, "");
        letter.setLetter_Subject(subjects.size() == 1 ? subjects.getFirst() : null);
        letter.commit();
        return letter;
    }

    /** Microflows name a letter by its key, so a second letter with the same template gets another one. */
    private String freeKey(String template) {
        String key = template;
        for (int n = 2; !withKey(key).isEmpty(); n++) {
            key = template + "-" + n;
        }
        return key;
    }

    private void refreshSources(Subject subject) throws CoreException {
        Map<String, epistola.proxies.Source> known = sourcesOf(subject);
        List<IMendixObject> changed = new ArrayList<>();
        for (Source found : AppModel.sources(subject.getEntity())) {
            epistola.proxies.Source source = known.remove(found.path());
            if (source == null) {
                source = new epistola.proxies.Source(context);
                source.setPath(found.path());
                source.setSource_Subject(subject);
            } else if (source.getAvailable()
                    && found.label().equals(source.getLabel())
                    && kind(found).equals(source.getKind())) {
                continue;
            }
            source.setLabel(found.label());
            source.setKind(kind(found));
            source.setAvailable(true);
            changed.add(source.getMendixObject());
        }
        for (epistola.proxies.Source gone : known.values()) {
            if (gone.getAvailable()) {
                gone.setAvailable(false);
                gone.setLabel(gone.getLabel() + " (no longer in the app)");
                changed.add(gone.getMendixObject());
            }
        }
        Core.commit(context, changed);
    }

    private static String kind(Source source) {
        return source.isList() ? LIST : source.kind().name();
    }

    private Map<String, epistola.proxies.Source> sourcesOf(Subject subject) {
        return Core.createXPathQuery("//Epistola.Source[Epistola.Source_Subject = $subject]")
                .setVariable("subject", subject.getMendixObject())
                .execute(context)
                .stream()
                .map(source -> epistola.proxies.Source.initialize(context, source))
                .collect(Collectors.toMap(source -> source.getPath(), Function.identity(), (one, other) -> one));
    }

    private List<LetterField> fieldsOf(Letter letter) {
        return Core.createXPathQuery("//Epistola.LetterField[Epistola.LetterField_Letter = $letter]")
                .setVariable("letter", letter.getMendixObject())
                .addSort("Position", true)
                .execute(context)
                .stream()
                .map(field -> LetterField.initialize(context, field))
                .toList();
    }

    /**
     * Brings the fields up to date with the template, and links those that nobody decided about by their names. The
     * caller commits the letter.
     */
    public void refresh(Letter letter) throws CoreException {
        List<Field> wanted = Connection.epistola().fields(catalog(letter), letter.getTemplate());
        Map<String, LetterField> known = new HashMap<>();
        for (LetterField field : fieldsOf(letter)) {
            known.put(field.getPath(), field);
        }
        List<LetterField> fields = new ArrayList<>();
        for (Field field : wanted) {
            LetterField stored = known.remove(field.path());
            if (stored == null) {
                stored = new LetterField(context);
                stored.setPath(field.path());
                stored.setLetterField_Letter(letter);
            }
            stored.setLabel(field.label());
            stored.setFieldType(field.type().name());
            stored.setPosition(fields.size());
            fields.add(stored);
        }
        for (LetterField gone : known.values()) {
            gone.delete();
        }
        link(letter, wanted, fields);
        Set<String> filled = new HashSet<>();
        for (LetterField field : fields) {
            if (field.getLetterField_Source() != null) {
                filled.add(field.getPath());
            }
        }
        Set<String> needed = DataContract.needed(wanted, filled);
        fields.forEach(field -> field.setRequired(needed.contains(field.getPath())));
        Core.commit(context, fields.stream().map(LetterField::getMendixObject).toList());
        summarize(letter, fields);
    }

    private void link(Letter letter, List<Field> wanted, List<LetterField> fields) throws CoreException {
        Subject subject = letter.getLetter_Subject();
        String entity = subject == null ? "" : subject.getEntity();
        List<Source> sources = AppModel.sources(entity);
        Map<String, Source> byPath = sources.stream().collect(Collectors.toMap(Source::path, Function.identity()));
        Map<String, Source> given = new HashMap<>();
        for (LetterField field : fields) { // A list comes before the fields in it.
            epistola.proxies.Source stored = field.getLetterField_Source();
            if (stored == null) {
                continue;
            }
            Subject of = stored.getSource_Subject();
            if (of == null || !of.getEntity().equals(entity)) { // The letter is about something else now.
                field.setLetterField_Source(null);
                field.setByHand(false);
                continue;
            }
            Source source = byPath.get(stored.getPath());
            if (source == null) {
                continue; // No longer in the app: the summary says so.
            }
            String list = FieldMatcher.listOf(field.getPath());
            boolean fits = (list == null || given.containsKey(list))
                    && FieldMatcher.choices(type(field), sources, list == null ? null : given.get(list))
                            .contains(source);
            if (fits) {
                given.put(field.getPath(), source);
            } else { // The type of the field changed, or its list gets other items.
                field.setLetterField_Source(null);
                field.setByHand(false);
            }
        }
        if (subject == null) {
            return;
        }
        Map<String, Source> matches = FieldMatcher.match(wanted, entity, sources, given);
        Map<String, epistola.proxies.Source> stored = sourcesOf(subject);
        for (LetterField field : fields) {
            Source match = matches.get(field.getPath());
            if (match != null && !field.getByHand() && field.getLetterField_Source() == null) {
                field.setLetterField_Source(stored.get(match.path()));
            }
        }
    }

    private static Type type(LetterField field) {
        return Type.valueOf(field.getFieldType());
    }

    /** Whether the app still has it, and as something that the field can show. */
    private static boolean isUsable(LetterField field, epistola.proxies.Source source) {
        Kind kind = source.getKind().equals(LIST) ? null : Kind.valueOf(source.getKind());
        return source.getAvailable() && FieldMatcher.fits(type(field), kind);
    }

    /** What an administrator should know at a glance. The page makes sentences of it, in the language of the user. */
    private void summarize(Letter letter, List<LetterField> fields) throws CoreException {
        List<String> gone = new ArrayList<>();
        List<String> needed = new ArrayList<>();
        List<String> optional = new ArrayList<>();
        List<String> empty = new ArrayList<>();
        for (LetterField field : letter.getLetter_Subject() == null ? List.<LetterField>of() : fields) {
            epistola.proxies.Source source = field.getLetterField_Source();
            String list = FieldMatcher.listOf(field.getPath());
            if (source != null && !isUsable(field, source)) {
                gone.add(field.getLabel());
            } else if (source == null && !(list != null && empty.contains(list))) {
                (field.getRequired() ? needed : optional).add(field.getLabel());
            }
            if (source == null) {
                empty.add(field.getPath());
            }
        }
        letter.setGone(inWords(gone));
        letter.setNeeded(inWords(needed));
        letter.setOptional(inWords(optional));
    }

    private static String inWords(List<String> fields) {
        return fields.isEmpty() ? null : String.join(", ", fields);
    }

    /** What can fill a field. */
    public List<IMendixObject> sourcesFor(LetterField field) throws CoreException {
        Letter letter = field.getLetterField_Letter();
        Subject subject = letter == null ? null : letter.getLetter_Subject();
        if (subject == null) {
            return List.of();
        }
        List<Source> sources = AppModel.sources(subject.getEntity());
        Source list = null;
        String listPath = FieldMatcher.listOf(field.getPath());
        if (listPath != null) {
            String source = fieldsOf(letter).stream()
                    .filter(each -> each.getPath().equals(listPath))
                    .map(Letters::sourcePath)
                    .findFirst()
                    .orElse("");
            list = sources.stream()
                    .filter(each -> each.path().equals(source))
                    .findFirst()
                    .orElse(null);
            if (list == null) {
                return List.of(); // First the list, then what is in it.
            }
        }
        Map<String, epistola.proxies.Source> stored = sourcesOf(subject);
        return FieldMatcher.choices(type(field), sources, list).stream()
                .filter(source -> stored.containsKey(source.path()))
                .map(source -> stored.get(source.path()).getMendixObject())
                .toList();
    }

    private static String sourcePath(LetterField field) {
        try {
            epistola.proxies.Source source = field.getLetterField_Source();
            return source == null ? "" : source.getPath();
        } catch (CoreException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The letters that employees can choose for a document, because it belongs to something that they are about. */
    public List<IMendixObject> offeredFor(IMendixObject document) throws CoreException {
        List<IMendixObject> result = new ArrayList<>();
        List<IMendixObject> objects = AppModel.subjectsOf(context, document);
        for (IMendixObject letter : Core.createXPathQuery("//Epistola.Letter[Offered = true()]")
                .addSort("Name", true)
                .execute(context)) {
            if (subject(Letter.initialize(context, letter), objects) != null) {
                result.add(letter);
            }
        }
        return result;
    }

    /** The letter with this name in microflows. */
    Letter byKey(String key) {
        List<IMendixObject> found = withKey(key);
        if (found.size() != 1) {
            throw new IllegalArgumentException(
                    found.isEmpty()
                            ? "There is no letter " + key + ". Add it on the page Letters of this app."
                            : "There are " + found.size() + " letters " + key + ". Give each a name of its own.");
        }
        return Letter.initialize(context, found.getFirst());
    }

    private List<IMendixObject> withKey(String key) {
        return Core.createXPathQuery("//Epistola.Letter[Key = $key]")
                .setVariable("key", key)
                .execute(context);
    }

    /** The object that a letter is about, or null when none of these is. */
    IMendixObject subject(Letter letter, List<IMendixObject> objects) throws CoreException {
        Subject subject = letter.getLetter_Subject();
        return subject == null
                ? null
                : objects.stream()
                        .filter(object -> object.isInstanceOf(subject.getEntity()))
                        .findFirst()
                        .orElse(null);
    }

    /** What the app knows for a letter about this object. */
    Map<String, Object> data(Letter letter, IMendixObject subject, String language, ZoneId zone) throws CoreException {
        Map<String, Source> available = AppModel.sources(
                        letter.getLetter_Subject().getEntity())
                .stream()
                .collect(Collectors.toMap(Source::path, Function.identity()));
        List<Link> links = new ArrayList<>();
        List<String> gone = new ArrayList<>();
        for (LetterField field : fieldsOf(letter)) {
            String path = sourcePath(field);
            Source source = available.get(path);
            if (source != null && FieldMatcher.fits(type(field), source.kind())) {
                links.add(new Link(field.getPath(), type(field), source.path(), source.kind()));
            } else if (!path.isEmpty()) {
                gone.add(field.getLabel());
            }
        }
        if (!gone.isEmpty()) { // Without it the letter would be made, and nobody would notice what it lacks.
            throw new IllegalStateException("The app no longer has the data for " + String.join(", ", gone)
                    + ". An administrator has to check the letter " + letter.getName() + ".");
        }
        return LetterData.collect(links, new MendixObject(context, subject), language, zone);
    }

    static Catalog catalog(Letter letter) {
        return new Catalog(letter.getRegistry(), letter.getNamespace(), letter.getCatalog());
    }
}
