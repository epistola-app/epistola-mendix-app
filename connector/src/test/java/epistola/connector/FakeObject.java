package epistola.connector;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** An object of the fictional insurance app, in memory. */
final class FakeObject implements SourceObject {

    private final String entity;
    private final Map<String, Object> attributes = new HashMap<>();
    private final Set<String> sameForEverybody = new HashSet<>();
    private final Map<String, List<FakeObject>> associations = new HashMap<>();

    FakeObject(String entity) {
        this.entity = entity;
    }

    FakeObject set(String attribute, Object value) {
        attributes.put(entity + "." + attribute, value);
        return this;
    }

    /** A date that is not localized. */
    FakeObject setForEverybody(String attribute, Object value) {
        sameForEverybody.add(entity + "." + attribute);
        return set(attribute, value);
    }

    FakeObject link(String association, FakeObject other) {
        associations.computeIfAbsent(association, key -> new ArrayList<>()).add(other);
        return this;
    }

    @Override
    public boolean isA(String other) {
        return entity.equals(other);
    }

    @Override
    public Object attribute(String qualifiedName) {
        return attributes.get(qualifiedName);
    }

    @Override
    public boolean isLocalized(String qualifiedName) {
        return !sameForEverybody.contains(qualifiedName);
    }

    @Override
    public String caption(String qualifiedName, String language) {
        return attributes.get(qualifiedName) + (language.startsWith("nl") ? " (nl)" : " (en)");
    }

    @Override
    public List<? extends SourceObject> associated(String association, String other) {
        return associations.getOrDefault(association, List.of());
    }

    static FakeObject policy() {
        FakeObject customer = new FakeObject("Policy.Customer")
                .set("FullName", "Sanne de Vries")
                .set("Address", "Voorbeeldstraat 12")
                .set("PostalCode", "3511 AB")
                .set("City", "Utrecht");
        return new FakeObject("Policy.Policy")
                .set("PolicyNumber", "2027-0042")
                .set("StartDate", java.util.Date.from(java.time.Instant.parse("2027-01-03T23:30:00Z")))
                .set("TotalPremium", new java.math.BigDecimal("1810.50"))
                .set("Frequency", "Yearly")
                .set("AutoRenew", true)
                .set(
                        "Remarks",
                        "<p>Thank you, <b>Sanne</b> &amp; co.</p><ul><li>Caf&eacute; cover</li></ul>"
                                + "<ol start='5'><li>Notice</li><li>Refund</li><li value='9'>Complaints</li></ol>")
                .link("Policy.Policy_Customer", customer)
                .link("Policy.Coverage_Policy", coverage("Storm", "2500", "310.25", 2))
                .link("Policy.Coverage_Policy", coverage("Fire", "125000", "1500.25", 1));
    }

    private static FakeObject coverage(String name, String amount, String premium, int order) {
        return new FakeObject("Policy.Coverage")
                .set("Name", name)
                .set("InsuredAmount", new java.math.BigDecimal(amount))
                .set("Premium", new java.math.BigDecimal(premium))
                .set("SortOrder", order);
    }
}
