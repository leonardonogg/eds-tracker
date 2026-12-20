package com.edstracker.importer.parser;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

import com.edstracker.account.AccountType;
import com.edstracker.importer.dto.ParsedStatement;
import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Component;

@Component
public class NubankCheckingCsvParser implements StatementParser {

	private static final char DELIMITER = ',';
	private static final int COLUMN_COUNT = 4;
	private static final String[] EXPECTED_HEADER = {"Data", "Valor", "Identificador", "Descrição"};
	private static final DateTimeFormatter DATE_FORMATTER = DateTimeFormatter.ofPattern("dd/MM/uuuu")
			.withResolverStyle(ResolverStyle.STRICT);
	private static final List<String> SAVING_KEYWORDS = List.of(
			"dinheiro guardado",
			"aplicação rdb",
			"resgate rdb",
			"cofrinho",
			"caixinha"
	);

	@Override
	public StatementFormat format() {
		return StatementFormat.NUBANK_CHECKING;
	}

	@Override
	public AccountType supportedAccountType() {
		return AccountType.CHECKING;
	}

	@Override
	public boolean supports(byte[] content) {
		String text = CsvParsingUtils.decodeUtf8OrNull(content);
		if (text == null) {
			return false;
		}
		try (CSVParser parser = CsvParsingUtils.openParser(text, DELIMITER)) {
			Iterator<CSVRecord> iterator = parser.iterator();
			if (!iterator.hasNext()) {
				return false;
			}
			return CsvParsingUtils.matchesHeader(iterator.next(), EXPECTED_HEADER);
		} catch (Exception ex) {
			return false;
		}
	}

	@Override
	public ParsedStatement parse(byte[] content) {
		String text = CsvParsingUtils.decodeUtf8(content);
		List<ParsedTransaction> transactions = new ArrayList<>();
		long lineNumber = 1;

		try (CSVParser parser = CsvParsingUtils.openParser(text, DELIMITER)) {
			Iterator<CSVRecord> iterator = parser.iterator();
			if (!iterator.hasNext()) {
				throw new StatementParseException("Statement file is empty");
			}
			CSVRecord header = iterator.next();
			lineNumber = Math.max(1, parser.getCurrentLineNumber());
			if (!CsvParsingUtils.matchesHeader(header, EXPECTED_HEADER)) {
				throw new StatementParseException("Line " + lineNumber + ": Invalid Nubank checking CSV header");
			}

			while (true) {
				lineNumber++;
				if (!iterator.hasNext()) {
					break;
				}
				CSVRecord record = iterator.next();
				lineNumber = Math.max(lineNumber, parser.getCurrentLineNumber());
				if (CsvParsingUtils.isBlankRecord(record)) {
					continue;
				}
				CsvParsingUtils.requireColumnCount(record, COLUMN_COUNT, lineNumber);

				LocalDate date = CsvParsingUtils.parseDate(record.get(0), DATE_FORMATTER, lineNumber);
				BigDecimal rawSignedAmount = CsvParsingUtils.parseNonZeroAmount(record.get(1), lineNumber);
				String externalId = CsvParsingUtils.requireNonBlank(record.get(2), "Identificador", lineNumber);
				String description = CsvParsingUtils.requireDescription(record.get(3), lineNumber);

				TransactionDirection direction = rawSignedAmount.signum() > 0
						? TransactionDirection.INFLOW
						: TransactionDirection.OUTFLOW;
				TransactionType type = classify(description, rawSignedAmount);

				transactions.add(new ParsedTransaction(
						date,
						description,
						rawSignedAmount.abs(),
						rawSignedAmount,
						type,
						direction,
						externalId
				));
			}
		} catch (Exception ex) {
			throw CsvParsingUtils.wrapCsvException(ex, lineNumber);
		}

		return new ParsedStatement(format(), transactions, null);
	}

	private TransactionType classify(String description, BigDecimal rawSignedAmount) {
		if (CsvParsingUtils.containsIgnoreCase(description, "pagamento de fatura")) {
			return TransactionType.TRANSFER;
		}
		for (String keyword : SAVING_KEYWORDS) {
			if (CsvParsingUtils.containsIgnoreCase(description, keyword)) {
				return TransactionType.SAVING;
			}
		}
		return rawSignedAmount.signum() > 0 ? TransactionType.INCOME : TransactionType.EXPENSE;
	}

}
