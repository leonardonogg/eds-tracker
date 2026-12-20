package com.edstracker.importer.parser;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CsvParsingUtilsTest {

	private static final DateTimeFormatter BR_DATE = DateTimeFormatter.ofPattern("dd/MM/uuuu")
			.withResolverStyle(ResolverStyle.STRICT);

	@Test
	void decodeUtf8StripsBomAndNormalizesLineEndings() {
		byte[] bomBytes = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};
		byte[] bodyBytes = "a,b\r\n1,2\r3,4".getBytes(StandardCharsets.UTF_8);
		byte[] combined = new byte[bomBytes.length + bodyBytes.length];
		System.arraycopy(bomBytes, 0, combined, 0, bomBytes.length);
		System.arraycopy(bodyBytes, 0, combined, bomBytes.length, bodyBytes.length);

		assertThat(CsvParsingUtils.decodeUtf8(combined)).isEqualTo("a,b\n1,2\n3,4");
		assertThat(CsvParsingUtils.stripBom("\uFEFFheader")).isEqualTo("header");
		assertThat(CsvParsingUtils.stripBom("header")).isEqualTo("header");
	}

	@Test
	void decodeUtf8RejectsEmptyAndBlankInput() {
		assertThatThrownBy(() -> CsvParsingUtils.decodeUtf8(new byte[0]))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("empty");
		assertThat(CsvParsingUtils.decodeUtf8OrNull(new byte[0])).isNull();
		assertThat(CsvParsingUtils.decodeUtf8OrNull("\uFEFF   \r\n".getBytes(StandardCharsets.UTF_8))).isNull();
	}

	@ParameterizedTest
	@CsvSource({
			"1234.56, 1234.56",
			"-10.00, -10.00",
			"'1,234.56', 1234.56",
			"9, 9.00",
			"+12.5, 12.50",
			"'50,00', 50.00",
			"'1.234,56', 1234.56",
			"'-1.050,00', -1050.00",
			"'0,00', 0.00",
			"'0.00', 0.00",
			"'-0,00', 0.00",
			"'- 16,24', -16.24",
			"'10.500', 10.50",
			"'1.000.000,99', 1000000.99"
	})
	void parseSignedAmountHandlesUsBrAndSpacedNegativeFormats(String raw, String expected) {
		BigDecimal result = CsvParsingUtils.parseSignedAmount(raw, 4);

		assertThat(result).isEqualTo(new BigDecimal(expected));
		assertThat(result.scale()).isEqualTo(2);
	}

	@Test
	void parseSignedAmountHandlesNonBreakingSpaces() {
		BigDecimal result = CsvParsingUtils.parseSignedAmount("- \u00A0 16,24", 7);

		assertThat(result).isEqualTo(new BigDecimal("-16.24"));
		assertThat(result.scale()).isEqualTo(2);
	}

	@ParameterizedTest
	@ValueSource(strings = {"0", "0.00", "0,00", "-0,00", " 0,00 "})
	void parseNonZeroAmountRejectsZeroWithLineNumber(String raw) {
		assertThatThrownBy(() -> CsvParsingUtils.parseNonZeroAmount(raw, 12))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 12")
				.hasMessageContaining("zero");
	}

	@ParameterizedTest
	@ValueSource(strings = {"", "   ", "abc", "1.2.3", "1,2,3", "10.555", "--10,00", "10,00-", "12.34,56", "12,34.56"})
	void parseSignedAmountRejectsInvalidValuesWithLineNumber(String raw) {
		assertThatThrownBy(() -> CsvParsingUtils.parseSignedAmount(raw, 9))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 9")
				.hasMessageContaining("Invalid amount");
	}

	@Test
	void normalizeWhitespaceAndRequireDescriptionCollapseSpaces() {
		assertThat(CsvParsingUtils.normalizeWhitespace("  Loja\t  Exemplo\u00A0 LTDA  "))
				.isEqualTo("Loja Exemplo LTDA");
		assertThat(CsvParsingUtils.requireDescription("  Pag*Steam  -\tParcela 1/3 ", 3))
				.isEqualTo("Pag*Steam - Parcela 1/3");
		assertThatThrownBy(() -> CsvParsingUtils.requireDescription("   \t ", 5))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 5")
				.hasMessageContaining("Description");
	}

	@Test
	void parseDateUsesStrictResolverAndIncludesLineNumberOnError() {
		assertThat(CsvParsingUtils.parseDate(" 03/12/2026 ", BR_DATE, 2))
				.isEqualTo(LocalDate.of(2026, 12, 3));

		assertThatThrownBy(() -> CsvParsingUtils.parseDate("31/02/2026", BR_DATE, 6))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 6")
				.hasMessageContaining("Invalid date");
		assertThatThrownBy(() -> CsvParsingUtils.parseDate(" ", BR_DATE, 7))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 7");
	}

}
