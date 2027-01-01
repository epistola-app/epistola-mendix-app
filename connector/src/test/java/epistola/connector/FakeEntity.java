package epistola.connector;

import java.util.ArrayList;
import java.util.List;

/** The model of the fictional insurance app, in memory. */
final class FakeEntity implements SourceEntity {

    private final String name;
    private final List<Attribute> attributes = new ArrayList<>();
    private final List<Association> associations = new ArrayList<>();

    FakeEntity(String name) {
        this.name = name;
    }

    FakeEntity with(String attribute, Kind kind) {
        attributes.add(new Attribute(attribute, kind));
        return this;
    }

    /** From many objects of this entity to one of the other, as Mendix draws it. */
    FakeEntity belongsTo(String association, FakeEntity one) {
        associations.add(new Association(association, one, false));
        if (one != this) { // Mendix follows one between objects of the same entity in this direction only.
            one.associations.add(new Association(association, this, true));
        }
        return this;
    }

    @Override
    public String name() {
        return name;
    }

    @Override
    public List<Attribute> attributes() {
        return attributes;
    }

    @Override
    public List<Association> associations() {
        return associations;
    }

    static FakeEntity policy() {
        FakeEntity customer = new FakeEntity("Policy.Customer")
                .with("FullName", Kind.TEXT)
                .with("Address", Kind.TEXT)
                .with("PostalCode", Kind.TEXT)
                .with("City", Kind.TEXT);
        FakeEntity policy = new FakeEntity("Policy.Policy")
                .with("PolicyNumber", Kind.TEXT)
                .with("StartDate", Kind.DATE_TIME)
                .with("TotalPremium", Kind.DECIMAL)
                .with("Frequency", Kind.ENUMERATION)
                .with("AutoRenew", Kind.BOOLEAN)
                .belongsTo("Policy.Policy_Customer", customer);
        new FakeEntity("Policy.Coverage")
                .with("Name", Kind.TEXT)
                .with("InsuredAmount", Kind.DECIMAL)
                .with("Premium", Kind.DECIMAL)
                .with("SortOrder", Kind.INTEGER)
                .belongsTo("Policy.Coverage_Policy", policy);
        return policy;
    }
}
