package epistola.implementation;

import com.mendix.core.Core;
import com.mendix.systemwideinterfaces.core.IContext;
import com.mendix.systemwideinterfaces.core.IMendixObject;
import com.mendix.systemwideinterfaces.core.meta.IMetaAssociation;
import com.mendix.systemwideinterfaces.core.meta.IMetaAssociation.AssociationOwner;
import com.mendix.systemwideinterfaces.core.meta.IMetaAssociation.AssociationType;
import com.mendix.systemwideinterfaces.core.meta.IMetaObject;
import com.mendix.systemwideinterfaces.core.meta.IMetaPrimitive;
import epistola.connector.SourceEntity;
import epistola.connector.SourceFields;
import epistola.connector.SourceFields.Source;
import epistola.proxies.Document;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;

/** What the domain model of the app says about letters. It only changes when the app restarts. */
final class AppModel {

    private static final Map<String, List<Source>> SOURCES = new ConcurrentHashMap<>();

    private AppModel() {}

    /** The entities that letters can be about: those that a specialization of Epistola.Document refers to. */
    static Set<String> subjects() {
        Set<String> result = new TreeSet<>();
        for (String entity : Core.getSubtypesOf(Document.entityName)) {
            for (IMetaAssociation association : toSubjects(Core.getMetaObject(entity))) {
                result.add(association.getChild().getName());
            }
        }
        return result;
    }

    /** What a letter about an entity can show. */
    static List<Source> sources(String entity) {
        IMetaObject found = Core.getMetaObject(entity);
        return found == null
                ? List.of() // A new version of the app no longer has it.
                : SOURCES.computeIfAbsent(entity, key -> SourceFields.of(new Entity(found)));
    }

    /** What a document belongs to, such as the policy that somebody makes a letter for. */
    static List<IMendixObject> subjectsOf(IContext context, IMendixObject document) {
        List<IMendixObject> result = new ArrayList<>();
        for (IMetaAssociation association : toSubjects(document.getMetaObject())) {
            result.addAll(Core.retrieveByPath(context, document, association.getName()));
        }
        return result;
    }

    private static List<? extends IMetaAssociation> toSubjects(IMetaObject document) {
        return document.getMetaAssociationsParent().stream()
                .filter(association ->
                        association.getType() == AssociationType.REFERENCE && isOfTheApp(association.getChild()))
                .toList();
    }

    private static boolean isOfTheApp(IMetaObject entity) {
        return !Set.of("System", "Epistola").contains(entity.getModuleName());
    }

    private record Entity(IMetaObject entity) implements SourceEntity {

        @Override
        public String name() {
            return entity.getName();
        }

        @Override
        public List<Attribute> attributes() {
            List<Attribute> result = new ArrayList<>();
            for (IMetaPrimitive attribute : entity.getMetaPrimitives()) {
                Kind kind = switch (attribute.getType()) {
                    case String -> Kind.TEXT;
                    case Integer, Long, AutoNumber -> Kind.INTEGER;
                    case Decimal -> Kind.DECIMAL;
                    case Boolean -> Kind.BOOLEAN;
                    case DateTime -> Kind.DATE_TIME;
                    case Enum -> Kind.ENUMERATION;
                    case HashString, Binary -> null; // Passwords, and files.
                };
                if (kind != null) {
                    result.add(new Attribute(attribute.getName(), kind));
                }
            }
            return result;
        }

        @Override
        public List<Association> associations() {
            List<Association> result = new ArrayList<>();
            for (IMetaAssociation from : entity.getMetaAssociationsParent()) {
                if (isOfTheApp(from.getChild())) {
                    boolean many = from.getType() == AssociationType.REFERENCESET;
                    result.add(new Association(from.getName(), new Entity(from.getChild()), many));
                }
            }
            for (IMetaAssociation to : entity.getMetaAssociationsChild()) {
                if (isOfTheApp(to.getParent()) && !isWithinOneFamily(to)) {
                    boolean one = to.getType() == AssociationType.REFERENCE && to.getOwner() == AssociationOwner.BOTH;
                    result.add(new Association(to.getName(), new Entity(to.getParent()), !one));
                }
            }
            return result;
        }

        /**
         * Such as an employee and the manager. Both sides have it then, and Mendix follows it from parent to child only, so
         * it must not be offered from the other side: that would print the manager as somebody who works for the employee.
         */
        private static boolean isWithinOneFamily(IMetaAssociation association) {
            IMetaObject parent = association.getParent();
            IMetaObject child = association.getChild();
            return parent.getName().equals(child.getName())
                    || parent.isSubClassOf(child.getName())
                    || child.isSubClassOf(parent.getName());
        }
    }
}
