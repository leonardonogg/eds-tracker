package com.edstracker.importer;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.importer.parser.CsvParsingUtils;
import org.springframework.stereotype.Component;

@Component
public class FingerprintGenerator {

	private static final HexFormat HEX_FORMAT = HexFormat.of();

	public List<String> generateAll(Long accountId, List<ParsedTransaction> transactions) {
		Objects.requireNonNull(accountId, "accountId must not be null");
		Objects.requireNonNull(transactions, "transactions must not be null");

		Map<String, Integer> syntheticOccurrences = new HashMap<>();
		List<String> fingerprints = new ArrayList<>(transactions.size());

		for (ParsedTransaction tx : transactions) {
			if (tx.externalId() != null && !tx.externalId().isBlank()) {
				fingerprints.add(generateExternal(accountId, tx.externalId()));
			}
			else {
				String synKey = buildSyntheticKey(tx.transactionDate(), tx.rawSignedAmount(), tx.description());
				int occurrenceIndex = syntheticOccurrences.merge(synKey, 1, Integer::sum);
				fingerprints.add(sha256Hex(accountId + "|SYN|" + synKey + "|" + occurrenceIndex));
			}
		}

		return List.copyOf(fingerprints);
	}

	public String generateExternal(Long accountId, String externalId) {
		Objects.requireNonNull(accountId, "accountId must not be null");
		if (externalId == null || externalId.isBlank()) {
			throw new IllegalArgumentException("externalId must not be blank");
		}
		return sha256Hex(accountId + "|EXT|" + externalId.trim());
	}

	public String generateSynthetic(
			Long accountId,
			LocalDate transactionDate,
			BigDecimal rawSignedAmount,
			String description,
			int occurrenceIndex
	) {
		Objects.requireNonNull(accountId, "accountId must not be null");
		Objects.requireNonNull(transactionDate, "transactionDate must not be null");
		Objects.requireNonNull(rawSignedAmount, "rawSignedAmount must not be null");
		Objects.requireNonNull(description, "description must not be null");
		if (occurrenceIndex < 1) {
			throw new IllegalArgumentException("occurrenceIndex must be at least 1");
		}
		String synKey = buildSyntheticKey(transactionDate, rawSignedAmount, description);
		return sha256Hex(accountId + "|SYN|" + synKey + "|" + occurrenceIndex);
	}

	private String buildSyntheticKey(LocalDate transactionDate, BigDecimal rawSignedAmount, String description) {
		String normalizedAmount = rawSignedAmount.setScale(2, RoundingMode.UNNECESSARY).toPlainString();
		String normalizedDescription = CsvParsingUtils.normalizeWhitespace(description).toLowerCase(Locale.ROOT);
		return transactionDate + "|" + normalizedAmount + "|" + normalizedDescription;
	}

	private String sha256Hex(String payload) {
		try {
			MessageDigest digest = MessageDigest.getInstance("SHA-256");
			return HEX_FORMAT.formatHex(digest.digest(payload.getBytes(StandardCharsets.UTF_8)));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("SHA-256 algorithm is not available", ex);
		}
	}

}
