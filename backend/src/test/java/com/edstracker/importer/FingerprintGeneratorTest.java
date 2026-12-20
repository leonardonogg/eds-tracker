package com.edstracker.importer;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FingerprintGeneratorTest {

	private final FingerprintGenerator generator = new FingerprintGenerator();

	@Test
	void generatesDeterministicExternalFingerprintTrimmingWhitespaceAndPreservingCase() {
		String first = generator.generateExternal(10L, "ext-AbC-123");
		String trimmed = generator.generateExternal(10L, "  ext-AbC-123  ");
		String differentCase = generator.generateExternal(10L, "ext-abc-123");
		String differentAccount = generator.generateExternal(11L, "ext-AbC-123");

		assertThat(first)
				.hasSize(64)
				.matches("^[0-9a-f]{64}$")
				.isEqualTo(trimmed)
				.isNotEqualTo(differentCase)
				.isNotEqualTo(differentAccount);
	}

	@Test
	void generatesDeterministicSyntheticFingerprintNormalizingWhitespaceCaseAndScale() {
		LocalDate date = LocalDate.of(2026, 11, 2);

		String base = generator.generateSynthetic(10L, date, new BigDecimal("24.50"), "Cafe Exemplo", 1);
		String normalizedVariant = generator.generateSynthetic(
				10L,
				date,
				new BigDecimal("24.5"),
				"  CAFE   exemplo\u00A0",
				1
		);
		String oppositeSign = generator.generateSynthetic(10L, date, new BigDecimal("-24.50"), "Cafe Exemplo", 1);
		String differentOccurrence = generator.generateSynthetic(10L, date, new BigDecimal("24.50"), "Cafe Exemplo", 2);
		String differentAccount = generator.generateSynthetic(11L, date, new BigDecimal("24.50"), "Cafe Exemplo", 1);

		assertThat(base)
				.hasSize(64)
				.matches("^[0-9a-f]{64}$")
				.isEqualTo(normalizedVariant)
				.isNotEqualTo(oppositeSign)
				.isNotEqualTo(differentOccurrence)
				.isNotEqualTo(differentAccount);
	}

	@Test
	void generateAllAssignsOccurrenceIndicesIndependentlyForIdenticalIdLessRows() {
		LocalDate date = LocalDate.of(2026, 11, 2);
		ParsedTransaction cafe1 = syntheticTx(date, "Cafe Exemplo", "24.50");
		ParsedTransaction cafe2 = syntheticTx(date, "  CAFE   Exemplo  ", "24.50");
		ParsedTransaction cafe3 = syntheticTx(date, "cafe exemplo", "24.50");
		ParsedTransaction otherDay = syntheticTx(date.plusDays(1), "Cafe Exemplo", "24.50");
		ParsedTransaction otherAmount = syntheticTx(date, "Cafe Exemplo", "25.00");
		ParsedTransaction blankExt = new ParsedTransaction(
				date,
				"Other Merchant",
				new BigDecimal("10.00"),
				new BigDecimal("10.00"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				"   "
		);

		List<String> fingerprints = generator.generateAll(
				7L,
				List.of(cafe1, cafe2, otherDay, cafe3, otherAmount, blankExt)
		);

		assertThat(fingerprints).containsExactly(
				generator.generateSynthetic(7L, date, new BigDecimal("24.50"), "Cafe Exemplo", 1),
				generator.generateSynthetic(7L, date, new BigDecimal("24.50"), "Cafe Exemplo", 2),
				generator.generateSynthetic(7L, date.plusDays(1), new BigDecimal("24.50"), "Cafe Exemplo", 1),
				generator.generateSynthetic(7L, date, new BigDecimal("24.50"), "Cafe Exemplo", 3),
				generator.generateSynthetic(7L, date, new BigDecimal("25.00"), "Cafe Exemplo", 1),
				generator.generateSynthetic(7L, date, new BigDecimal("10.00"), "Other Merchant", 1)
		);
	}

	@Test
	void generateAllUsesExternalStrategyWhenExternalIdIsPresentAndHandlesEmptyList() {
		assertThat(generator.generateAll(1L, List.of())).isEmpty();

		ParsedTransaction extTx = new ParsedTransaction(
				LocalDate.of(2026, 11, 1),
				"Salary",
				new BigDecimal("2500.00"),
				new BigDecimal("2500.00"),
				TransactionType.INCOME,
				TransactionDirection.INFLOW,
				"  uuid-123  "
		);

		assertThat(generator.generateAll(1L, List.of(extTx)))
				.containsExactly(generator.generateExternal(1L, "uuid-123"));
	}

	@Test
	void validatesInvalidArguments() {
		assertThatThrownBy(() -> generator.generateExternal(1L, "   "))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> generator.generateSynthetic(
				1L,
				LocalDate.of(2026, 11, 2),
				new BigDecimal("10.00"),
				"Coffee",
				0
		)).isInstanceOf(IllegalArgumentException.class);
	}

	private ParsedTransaction syntheticTx(LocalDate date, String description, String rawSignedAmount) {
		BigDecimal raw = new BigDecimal(rawSignedAmount);
		return new ParsedTransaction(
				date,
				description,
				raw.abs(),
				raw,
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null
		);
	}

}
