package com.example.backend.ai;

import com.example.backend.ai.AiRequestAccounting.Usage;
import com.example.backend.ai.GiftRetrieval.Candidate;

import java.util.List;

interface GiftRanker {
    record Pick(Candidate product, String reason) {}
    record Ranking(List<Pick> picks, Usage usage) {}

    String model();

    Ranking rank(GiftCriteria criteria, List<Candidate> candidates, int limit);
}
