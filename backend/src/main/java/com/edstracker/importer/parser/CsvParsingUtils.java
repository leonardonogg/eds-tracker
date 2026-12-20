package com.edstracker.importer.parser;

import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.regex.Pattern;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.jspecify.annotations.Nullable;

public final class CsvParsingUtils {

	private static final String UTF8_BOM = "\uFEFF";
	private static final Pattern WHITESPACE_RUN = Pattern.compile("[\\s\\u00A0]+");
	private static final Pattern BR_THOUSANDS_DECIMAL = Pattern.compile("^\\d{1,3}(\\.\\d{3})+,\\d+$");
	private static final Pattern US_THOUSANDS_DECIMAL = Pattern.compile("^\\d{1,3}(,\\d{3})+\\.\\d+$");
	private static final Pattern BR_DECIMAL = Pattern.compile("^\\d+,\\d+$");
	private static final Pattern US_DECIMAL = Pattern.compile("^\\d+\\.\\d+$");
	private static final Pattern INTEGER_ONLY = Pattern.compile("^\\d+$");
	private static final BigDecimal ZERO_SCALED = BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);

	private CsvParsingUtils() {
	}

	public static String decodeUtf8(byte[] content) {
		String decoded = decodeUtf8OrNull(content);
		if (decoded == null) {
			throw new StatementParseException("Statement file is empty");
		}
		return decoded;
	}

	public static @Nullable String decodeUtf8OrNull(byte[] content) {
		if (content == null || content.length == 0) {
			return null;
		}
		String text = new String(content, StandardCharsets.UTF_8);
		text = stripBom(text);
		text = text.replace("\r\n", "\n").replace("\r", "\n");
		return text.isBlank() ? null : text;
	}

	public static String stripBom(String text) {
		if (text != null && text.startsWith(UTF8_BOM)) {
			return text.substring(1);
		}
		return text;
	}

	public static String normalizeWhitespace(@Nullable String raw) {
		if (raw == null) {
			return "";
		}
		return WHITESPACE_RUN.matcher(raw).replaceAll(" ").trim();
	}

	public static String requireDescription(@Nullable String raw, long lineNumber) {
		String normalized = normalizeWhitespace(raw);
		if (normalized.isEmpty()) {
			throw new StatementParseException("Line " + lineNumber + ": Description must not be blank");
		}
		return normalized;
	}

	public static String requireNonBlank(@Nullable String raw, String fieldName, long lineNumber) {
		String trimmed = raw == null ? "" : raw.trim();
		if (trimmed.isEmpty()) {
			throw new StatementParseException("Line " + lineNumber + ": " + fieldName + " must not be blank");
		}
		return trimmed;
	}

	public static LocalDate parseDate(@Nullable String raw, DateTimeFormatter formatter, long lineNumber) {
		String trimmed = raw == null ? "" : raw.trim();
		if (trimmed.isEmpty()) {
			throw new StatementParseException("Line " + lineNumber + ": Date must not be blank");
		}
		try {
			return LocalDate.parse(trimmed, formatter);
		} catch (DateTimeParseException ex) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid date '" + trimmed + "'", ex);
		}
	}

	public static BigDecimal parseSignedAmount(@Nullable String raw, long lineNumber) {
		if (raw == null) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid amount 'null'");
		}
		String compact = WHITESPACE_RUN.matcher(raw).replaceAll("");
		if (compact.isEmpty()) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid amount '" + raw + "'");
		}

		String sign = "";
		String unsigned = compact;
		char first = compact.charAt(0);
		if (first == '+' || first == '-') {
			sign = first == '-' ? "-" : "";
			unsigned = compact.substring(1);
		}

		String normalized = normalizeUnsignedNumber(unsigned);
		if (normalized == null) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid amount '" + raw + "'");
		}

		BigDecimal parsed;
		try {
			parsed = new BigDecimal(sign + normalized);
		} catch (NumberFormatException ex) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid amount '" + raw + "'", ex);
		}

		if (parsed.signum() == 0) {
			return ZERO_SCALED;
		}

		BigDecimal stripped = parsed.stripTrailingZeros();
		if (stripped.scale() > 2) {
			throw new StatementParseException("Line " + lineNumber + ": Invalid amount '" + raw + "'");
		}
		return stripped.setScale(2, RoundingMode.UNNECESSARY);
	}

	public static BigDecimal parseNonZeroAmount(@Nullable String raw, long lineNumber) {
		BigDecimal amount = parseSignedAmount(raw, lineNumber);
		if (amount.signum() == 0) {
			throw new StatementParseException("Line " + lineNumber + ": Transaction amount must not be zero");
		}
		return amount;
	}

	public static boolean containsIgnoreCase(String text, String keyword) {
		return text.toLowerCase(Locale.ROOT).contains(keyword.toLowerCase(Locale.ROOT));
	}

	public static CSVParser openParser(String content, char delimiter) throws IOException {
		CSVFormat format = CSVFormat.DEFAULT.builder()
				.setDelimiter(delimiter)
				.setIgnoreEmptyLines(false)
				.setTrim(false)
				.get();
		return format.parse(new StringReader(content));
	}

	public static boolean isBlankRecord(CSVRecord record) {
		return record.size() == 0 || (record.size() == 1 && record.get(0).isBlank());
	}

	public static boolean matchesHeader(CSVRecord record, String... expected) {
		if (record.size() != expected.length) {
			return false;
		}
		for (int i = 0; i < expected.length; i++) {
			if (!record.get(i).trim().equals(expected[i])) {
				return false;
			}
		}
		return true;
	}

	public static void requireColumnCount(CSVRecord record, int expectedColumns, long lineNumber) {
		if (record.size() != expectedColumns) {
			throw new StatementParseException(
					"Line " + lineNumber + ": Expected " + expectedColumns + " columns but found " + record.size()
			);
		}
	}

	public static StatementParseException wrapCsvException(Exception ex, long lineNumber) {
		if (ex instanceof StatementParseException parseEx) {
			return parseEx;
		}
		String message = ex.getMessage();
		if (ex instanceof UncheckedIOException || ex instanceof IOException || ex instanceof IllegalStateException) {
			return new StatementParseException(
					"Line " + lineNumber + ": Malformed CSV syntax" + (message != null ? " (" + message + ")" : ""),
					ex
			);
		}
		return new StatementParseException("Line " + lineNumber + ": Failed to parse CSV", ex);
	}

	private static @Nullable String normalizeUnsignedNumber(String unsigned) {
		if (unsigned.isEmpty()) {
			return null;
		}
		int lastComma = unsigned.lastIndexOf(',');
		int lastDot = unsigned.lastIndexOf('.');

		if (lastComma >= 0 && lastDot >= 0) {
			if (lastComma > lastDot && BR_THOUSANDS_DECIMAL.matcher(unsigned).matches()) {
				return unsigned.replace(".", "").replace(',', '.');
			}
			if (lastDot > lastComma && US_THOUSANDS_DECIMAL.matcher(unsigned).matches()) {
				return unsigned.replace(",", "");
			}
			return null;
		}
		if (lastComma >= 0) {
			return BR_DECIMAL.matcher(unsigned).matches() ? unsigned.replace(',', '.') : null;
		}
		if (lastDot >= 0) {
			return US_DECIMAL.matcher(unsigned).matches() ? unsigned : null;
		}
		return INTEGER_ONLY.matcher(unsigned).matches() ? unsigned : null;
	}

}
