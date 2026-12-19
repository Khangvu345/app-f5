package com.example.backend.ai;

import com.example.backend.ai.GiftRetrieval.Candidate;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;

/** Rank the whole eligible snapshot before limiting the Gemini prompt. */
final class GiftSearch {
    private static final Pattern MARKS = Pattern.compile("\\p{M}+");
    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Map<String, String> ALIASES = Map.ofEntries(
            Map.entry("da bong", "bong da"), Map.entry("tuc cau", "bong da"),
            Map.entry("soccer", "bong da"), Map.entry("football", "bong da"),
            Map.entry("choi nhac", "am nhac"),
            Map.entry("mot sach", "doc sach"),
            Map.entry("chup hinh", "chup anh"), Map.entry("photography", "nhiep anh"),
            Map.entry("trong cay", "cham cay"), Map.entry("nau nuong", "nau an"),
            Map.entry("quan vot", "tennis"), Map.entry("ve tranh", "hoi hoa"),
            Map.entry("cafe", "ca phe"), Map.entry("luyen chay", "chay bo"),
            Map.entry("di phuot", "du lich"), Map.entry("da banh", "bong da"));

    // Listening to music does not imply playing an instrument. Use the activity,
    // not just the broad "âm nhạc" tag, when distinguishing equipment.
    private static final Map<String, List<String>> ACTIVITY_TERMS = Map.of(
            "nghe nhac", List.of("tai nghe", "loa", "may nghe nhac", "dia than"),
            "doc truyen", List.of("truyen", "tieu thuyet", "manga", "comic", "trinh tham"));
    private static final Map<String, String> RELATED_TAG = Map.ofEntries(
            Map.entry("nghe nhac", "am nhac"), Map.entry("doc truyen", "doc sach"), Map.entry("dau bep", "nau an"), Map.entry("lam banh", "nha bep"),
            Map.entry("hoa si", "hoi hoa"), Map.entry("nhac si", "am nhac"),
            Map.entry("nhiep anh gia", "nhiep anh"), Map.entry("giao vien", "viet tay"),
            Map.entry("cam trai", "da ngoai"), Map.entry("chay marathon", "chay bo"),
            Map.entry("trong hoa", "lam vuon"), Map.entry("tap gym", "the thao"),
            Map.entry("thiet ke do hoa", "thiet ke"), Map.entry("lap ghep", "lap rap"));

    private final float[] query = GiftVectorIndex.empty();
    private final Map<String, String> preferences = new TreeMap<>();
    private final List<String> excluded;
    private final String occasion;
    private final String relationship;
    private final String ageGroup;
    private final String note;
    private final boolean adult;
    private final boolean requireClothing;
    private final boolean avoidClothing;

    // Match a requested product type, not references like "sách về quần áo" or "tủ quần áo".
    private static final Pattern CLOTHING_REQUEST = Pattern.compile(
            "^(?:(?:toi|minh|em|ban|hay|chi|muon|can|tim|mua|tang|chon|goi y|uu tien|qua|la|ve|mot bo) )*"
                    + "(?:quan ao|trang phuc|do mac)(?: |$)");
    private static final Pattern NO_CLOTHING = Pattern.compile(
            "(?:^| )(?:khong|tranh|loai tru|dung)(?: (?:muon|mua|tang|chon|goi y|lay|thich))* (?:quan ao|trang phuc|do mac)(?: |$)");

    private static boolean clothingType(String term) {
        return term.equals("quan ao") || term.equals("trang phuc") || term.equals("do mac");
    }

    private static boolean isClothing(Candidate product) {
        if (product.profile() != null) {
            return switch (product.profile().kind()) {
                case "Áo thể thao", "Quần thể thao", "Đồ bơi" -> true;
                default -> false;
            };
        }
        String category = fold(product.category());
        if (contains(category, "sach")) return false;
        String title = fold(product.title());
        return clothingType(category) || title.startsWith("ao ") || title.startsWith("quan ")
                || title.startsWith("vay ") || title.startsWith("dam ") || title.startsWith("hoodie ");
    }

    GiftSearch(GiftCriteria criteria) {
        excluded = criteria.avoid().stream().map(GiftSearch::fold).filter(t -> !t.isEmpty()).toList();
        for (var terms : List.of(criteria.interests(), criteria.occupations())) {
            for (String value : terms) {
                String key = fold(value);
                if (!key.isBlank() && !excluded.contains(key)) preferences.put(value, key);
            }
        }
        preferences.keySet().forEach(term -> context(term, 1));
        occasion = fold(criteria.occasion());
        note = fold(criteria.additionalInstruction());
        avoidClothing = excluded.stream().anyMatch(GiftSearch::clothingType) || NO_CLOTHING.matcher(note).find();
        requireClothing = CLOTHING_REQUEST.matcher(note).find()
                || (note.isEmpty() && (clothingType(occasion) || (criteria.interests().size() == 1
                    && clothingType(fold(criteria.interests().getFirst())))));
        context(criteria.additionalInstruction(), 0.8f);
        context(criteria.occasion(), 0.35f);
        context(criteria.relationship(), 0.25f);
        Integer age = criteria.age();
        adult = age != null && age >= 18;
        relationship = fold(criteria.relationship());
        ageGroup = age == null ? "" : age < 12 ? "trẻ em" : age < 18 ? "tuổi đi học" : "người trưởng thành";
        if (age != null) context(age < 12 ? "trẻ em" : age < 18 ? "thiếu niên"
                : age < 60 ? "người trưởng thành" : "người lớn tuổi", 0.3f);
        GiftVectorIndex.unit(query);
    }

    private void context(String value, float weight) {
        if (value == null || value.isBlank()) return;
        String normalized = GiftCriteria.normalize(value);
        GiftVectorIndex.add(query, GiftVectorIndex.phrase(NON_WORD.matcher(normalized).replaceAll(" ").strip()), weight);
    }

    static String fold(String text) {
        if (text == null) return "";
        String value = Normalizer.normalize(GiftCriteria.normalize(text), Normalizer.Form.NFD);
        value = NON_WORD.matcher(MARKS.matcher(value).replaceAll("").replace('đ', 'd')).replaceAll(" ").strip();
        value = " " + value + " ";
        for (var alias : ALIASES.entrySet()) {
            value = value.replace(" " + alias.getKey() + " ", " " + alias.getValue() + " ");
        }
        return value.strip();
    }

    private static boolean contains(String text, String term) {
        return !term.isBlank() && (" " + text + " ").contains(" " + term + " ");
    }

    private record Hit(Candidate product, double score) {}

    List<Candidate> rank(List<Candidate> products) {
        return rank(products, Map.of());
    }

    List<Candidate> rank(List<Candidate> products, Map<String, float[]> vectors) {
        var hits = new ArrayList<Hit>();
        if (requireClothing && avoidClothing) return List.of();
        boolean hasVector = GiftVectorIndex.dot(query, query) > 0;
        for (var product : products) {
            if ((requireClothing || avoidClothing) && isClothing(product) != requireClothing) continue;
            var profile = product.profile();
            var features = product.searchTags();
            var tags = features.stream().map(GiftSearch::fold).filter(t -> !t.isBlank()).toList();
            String title = GiftCriteria.normalize(product.title());
            String words = profile == null ? fold(title + " " + (product.description() == null ? "" : product.description()))
                    : fold(title + " " + profile.kind() + " " + String.join(" ", profile.storeFacts()));
            if (excluded.stream().anyMatch(term -> contains(words, term)
                    || tags.stream().anyMatch(tag -> contains(tag, term)))) continue;

            var evidence = new TreeSet<>(product.matches());
            evidence.retainAll(features);
            if (requireClothing) evidence.add("quần áo");
            boolean unrelatedAccessory = false;
            double score = 0;
            for (var preference : preferences.entrySet()) {
                String term = preference.getValue();
                boolean direct = contains(words, term) || tags.stream().anyMatch(tag -> tag.equals(term)
                        || (tag.contains(" ") && contains(term, tag)));
                for (var activity : ACTIVITY_TERMS.entrySet()) {
                    if (!contains(term, activity.getKey())) continue;
                    direct |= activity.getValue().stream().anyMatch(noun -> contains(words, noun));
                    if (!direct && activity.getKey().equals("nghe nhac") && tags.contains("nhac cu")) {
                        unrelatedAccessory = true;
                    }
                }
                if (direct) evidence.add(preference.getKey());
                String related = RELATED_TAG.get(term);
                if (related != null && tags.contains(related)) score += 0.45;
            }
            if (unrelatedAccessory && evidence.isEmpty() && note.isEmpty()) continue;
            score += 2 * evidence.size();
            if (tags.stream().anyMatch(tag -> contains(occasion, tag))) score += 0.65;
            if (tags.stream().anyMatch(tag -> contains(note, tag))) score += 0.35;
            // Editorial context is a soft preference. It cannot veto a product or manufacture a tag match.
            if (profile != null) {
                if (profile.occasions().stream().anyMatch(v -> contains(occasion, fold(v)))) score += 0.17;
                if (profile.relationships().stream().anyMatch(v -> contains(relationship, fold(v)))) score += 0.09;
                if (profile.ageGroups().contains(ageGroup)) score += 0.08;
                if (profile.occupations().stream().anyMatch(v -> preferences.containsValue(fold(v)))) score += 0.22;
                if (profile.personality().stream().anyMatch(v -> contains(note, fold(v)))) score += 0.10;
                if (profile.style().stream().anyMatch(v -> contains(note, fold(v)))) score += 0.10;
            }
            if (adult && evidence.isEmpty() && (tags.contains("do choi") || tags.contains("thieu nhi"))) score -= 0.3;
            float[] vector = vectors.get(product.productId() + ":" + product.productVersion());
            if (vector == null && profile != null) vector = GiftVectorIndex.product(title, product.tags());
            if (vector != null && hasVector) {
                score += (GiftVectorIndex.dot(query, vector) - 0.80) * 6;
            } else {
                // New/edited products are searchable immediately without reusing a stale title embedding.
                float[] sum = GiftVectorIndex.empty();
                for (var tag : product.tags()) GiftVectorIndex.add(sum, GiftVectorIndex.phrase(tag), 1);
                // Keep equally supported tags tied rather than letting the wording of a role outweigh an interest.
                if (evidence.isEmpty()) score += GiftVectorIndex.dot(query, GiftVectorIndex.unit(sum)) * 0.15;
            }
            hits.add(new Hit(product.withMatches(List.copyOf(evidence)), score));
        }
        hits.sort(Comparator.comparingDouble(Hit::score).reversed()
                .thenComparingLong(hit -> Long.parseLong(hit.product().productId())));
        // Surface distinct titles before variants. Preserve variants for later history pages.
        var titles = new HashSet<String>();
        var unique = new ArrayList<Candidate>();
        var variants = new ArrayList<Candidate>();
        for (var hit : hits) {
            var item = hit.product();
            (titles.add(GiftCriteria.normalize(item.title())) ? unique : variants).add(item);
        }
        unique.addAll(variants);
        return unique;
    }

    // The phone fetches extra pages to replace previously seen items. Never fill a
    // partial model response with arbitrary products just because they fit the budget.
    static List<Candidate> replacements(List<Candidate> ranked, GiftRanker.Ranking result, int limit) {
        if (result.picks().size() < limit) return List.of();
        if (result.picks().stream().allMatch(p -> !p.product().matches().isEmpty())) {
            return ranked.stream().filter(p -> !p.matches().isEmpty()).toList();
        }
        return ranked;
    }

    // A broad interest may mostly retrieve equipment that needs an unconfirmed skill.
    // Keep direct hits first, then offer occasion alternatives without inventing matches.
    static List<Candidate> forRanking(List<Candidate> ranked, int pageSize, String occasion) {
        var direct = ranked.stream().filter(item -> !item.matches().isEmpty()).limit(40).toList();
        if (direct.size() < pageSize) return shortlist(ranked, 40);
        String target = fold(occasion);
        if (target.isBlank() || direct.stream().anyMatch(item -> fitsOccasion(item, target))) return direct;

        var alternatives = ranked.stream().filter(item -> item.matches().isEmpty() && fitsOccasion(item, target))
                .limit(12).toList();
        var options = new ArrayList<>(direct.subList(0, Math.min(direct.size(), 40 - alternatives.size())));
        options.addAll(alternatives);
        return List.copyOf(options);
    }

    private static boolean fitsOccasion(Candidate item, String target) {
        return item.profile() != null && item.profile().occasions().stream()
                .anyMatch(value -> target.equals(fold(value)));
    }

    // Keep strong matches first and leave room for other categories in a broad search.
    static List<Candidate> shortlist(List<Candidate> ranked, int limit) {
        var selected = new ArrayList<Candidate>();
        var overflow = new ArrayList<Candidate>();
        var counts = new HashMap<String, Integer>();
        for (var item : ranked) {
            if (selected.size() == limit) break;
            if (item.matches().isEmpty() && counts.merge(item.category(), 1, Integer::sum) > 8) overflow.add(item);
            else selected.add(item);
        }
        selected.addAll(overflow.subList(0, Math.min(limit - selected.size(), overflow.size())));
        return List.copyOf(selected);
    }
}
