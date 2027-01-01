package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.core.CoreException;
import com.mendix.logging.ILogNode;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixIdentifier;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import epistola.connector.EpistolaDocuments;
import epistola.connector.EpistolaDocuments.Pdf;
import epistola.connector.EpistolaDocuments.Progress;
import epistola.connector.EpistolaDocuments.State;
import epistola.connector.EpistolaException;
import epistola.proxies.Document;
import epistola.proxies.DocumentStatus;
import epistola.proxies.Letter;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Letters that an employee completes in Epistola's form: open it, and fetch the PDF when it is made. */
public final class LetterDocuments {

    private static final ILogNode LOG = Core.getLogger("Epistola");

    /** How long a page waits for what is being made. Longer than Epistola takes to begin, which is five seconds. */
    private static final Duration PATIENCE = Duration.ofSeconds(10);

    /**
     * The last documents that were started. Somebody who clicks twice would otherwise start two letters in Epistola, and the
     * app would know only one: the status is in the database when the first click is done. Another server does not see this.
     */
    private static final Set<Long> STARTED =
            Collections.synchronizedSet(Collections.newSetFromMap(new LinkedHashMap<>() {
                @Override
                protected boolean removeEldestEntry(Map.Entry<Long, Boolean> eldest) {
                    return size() > 1000;
                }
            }));

    private final IContext context;

    public LetterDocuments(IContext context) {
        this.context = context;
    }

    /** @return the address of the form, or an empty text when the letter was started but its form does not open yet */
    public String start(Letter letter, Document document, String returnTo) throws CoreException {
        long id = document.getMendixObject().getId().toLong();
        if (document.getStatus() != DocumentStatus.Started || !STARTED.add(id)) {
            throw new IllegalStateException("This document has a letter already.");
        }
        try {
            return start(letter, document, returnTo, new Letters(context));
        } catch (CoreException | RuntimeException e) {
            STARTED.remove(id);
            throw e;
        }
    }

    private String start(Letter letter, Document document, String returnTo, Letters letters) throws CoreException {
        IMendixObject subject = letters.subject(letter, AppModel.subjectsOf(context, document.getMendixObject()));
        if (subject == null || !letter.getOffered()) {
            throw new IllegalArgumentException("This letter is not for this.");
        }
        String language = Core.getLanguage(context).getCode();
        Map<String, Object> data = letters.data(letter, subject, language, DocumentGenerator.timeZone(context));
        UUID request = Connection.epistola()
                .start(Letters.catalog(letter), letter.getTemplate(), letter.getName(), data, language, returnTo);
        // Before anything else can fail: without the request, nobody can complete the letter or fetch its PDF.
        document.setRequestId(request.toString());
        document.setLetterName(letter.getName());
        document.setStatus(DocumentStatus.Waiting);
        document.setCheckedAt(new Date());
        document.commit();
        try {
            return address(Connection.epistola().progress(request));
        } catch (EpistolaException | IllegalStateException e) {
            LOG.warn("A letter was started, but its form does not open yet.", e);
            return "";
        }
    }

    /** A fresh address of the form: each works once, and for minutes. */
    public String resume(Document document) {
        return address(Connection.epistola().progress(UUID.fromString(document.getRequestId())));
    }

    private static String address(Progress progress) {
        URI form = progress.form();
        if (form == null) {
            throw new IllegalStateException("It does not wait to be completed any more.");
        }
        return form.toString();
    }

    /** Asks how far the documents are and stores the PDFs that are ready. One that fails does not stop the others. */
    public List<IMendixObject> update(List<IMendixObject> documents) throws CoreException {
        Instant deadline = Instant.now().plus(PATIENCE);
        List<IMendixObject> result = new ArrayList<>();
        for (IMendixObject object : documents) {
            if (isOpen(Document.initialize(context, object))) {
                try {
                    update(object.getId(), deadline);
                } catch (CoreException | RuntimeException e) {
                    LOG.warn("A document could not be updated; the next time may succeed.", e);
                }
                result.add(Core.retrieveId(context, object.getId()));
            } else {
                result.add(object);
            }
        }
        return result;
    }

    private static boolean isOpen(Document document) {
        return document.getStatus() == DocumentStatus.Waiting || document.getStatus() == DocumentStatus.Busy;
    }

    /** In a context of its own, so that the PDF is safe in the app before Epistola deletes it. */
    private static void update(IMendixIdentifier id, Instant deadline) throws CoreException {
        Document document = Document.load(Core.createSystemContext(), id);
        if (!isOpen(document)) {
            return;
        }
        // Whatever happens next: the scheduled event takes those first that it has not asked about for the longest time.
        document.setCheckedAt(new Date());
        document.commit();

        EpistolaDocuments epistola = Connection.epistola();
        UUID request = UUID.fromString(document.getRequestId());
        Progress progress = epistola.progress(request);
        while (progress.state() == State.BUSY && Instant.now().isBefore(deadline)) {
            pause();
            progress = epistola.progress(request);
        }
        Pdf pdf = progress.state() == State.DONE ? epistola.download(request) : null;
        if (store(id, progress, pdf) && pdf != null) {
            Connection.forget(pdf);
        }
    }

    /** @return false when another page or the scheduled event was first; what that stored stays */
    private static synchronized boolean store(IMendixIdentifier id, Progress progress, Pdf pdf) throws CoreException {
        IContext own = Core.createSystemContext();
        Document document = Document.load(own, id);
        if (!isOpen(document)) {
            return false;
        }
        document.setStatus(
                switch (progress.state()) {
                    case WAITING -> DocumentStatus.Waiting;
                    case BUSY -> DocumentStatus.Busy;
                    case DONE -> DocumentStatus.Done;
                    case CANCELLED -> DocumentStatus.Cancelled;
                    case FAILED -> DocumentStatus.Failed;
                });
        document.setProblem(progress.problem());
        if (pdf == null) {
            document.commit();
        } else {
            String name = DocumentGenerator.fileName(document.getLetterName());
            Core.storeFileDocumentContent(
                    own, document.getMendixObject(), name, new ByteArrayInputStream(pdf.content()));
        }
        return true;
    }

    private static void pause() {
        try {
            Thread.sleep(300);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new EpistolaException("Waiting for Epistola was interrupted.", e);
        }
    }
}
