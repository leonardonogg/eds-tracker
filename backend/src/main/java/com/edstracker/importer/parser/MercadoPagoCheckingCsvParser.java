package com.edstracker.importer.parser;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

import com.edstracker.account.AccountType;
import com.edstracker.importer.dto.ParsedBalanceSnapshot;
import com.edstracker.importer.dto.ParsedStatement;
import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Component;

@Component
public class MercadoPagoCheckingCsvParser implements StatementParser {

	private static final char DELIMITER = ';';
	private static final int SUMMARY_COLUMN_COUNT = 4;
	private static final int TRANSACTION_COLUMN_COUNT = 5;
	private static final String[] SUMMARY_HEADER = {
			"INITIAL_BALANCE", "CREDITS", "DEBITS", "FINAL_BALANCE"
	};
	private static final String[] TRANSACTION_HEADER = {
			"RELEASE_DATE", "TRANSACTION_TYPE", "REFERENCE_ID", "TRANSACTION_NET_AMOUNT", "PARTIAL_BALANCE"
	};
	private static final DateTimeFormatter DATE_FORMATTER = DateTimeFormatter.ofPattern("dd-MM-uuuu")
			.withResolverStyle(ResolverStyle.STRICT);

	@Override
	public StatementFormat format() {
		return StatementFormat.MERCADO_PAGO_CHECKING;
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
			if (!iterator.hasNext() || !CsvParsingUtils.matchesHeader(iterator.next(), SUMMARY_HEADER)) {
				return false;
			}
			if (!iterator.hasNext() || iterator.next().size() != SUMMARY_COLUMN_COUNT) {
				return false;
			}
			CSVRecord transactionHeader = nextNonBlankRecord(iterator, parser, new long[1]);
			return transactionHeader != null && CsvParsingUtils.matchesHeader(transactionHeader, TRANSACTION_HEADER);
		} catch (Exception ex) {
			return false;
		}
	}

	@Override
	public ParsedStatement parse(byte[] content) {
		String text = CsvParsingUtils.decodeUtf8(content);
		List<ParsedTransaction> transactions = new ArrayList<>();
		BigDecimal finalBalance;
		LocalDate maxReleaseDate = null;
		long[] lineRef = {1};

		try (CSVParser parser = CsvParsingUtils.openParser(text, DELIMITER)) {
			Iterator<CSVRecord> iterator = parser.iterator();
			if (!iterator.hasNext()) {
				throw new StatementParseException("Statement file is empty");
			}

			CSVRecord summaryHeader = iterator.next();
			lineRef[0] = Math.max(1, parser.getCurrentLineNumber());
			if (!CsvParsingUtils.matchesHeader(summaryHeader, SUMMARY_HEADER)) {
				throw new StatementParseException("Line " + lineRef[0] + ": Invalid Mercado Pago summary header");
			}

			lineRef[0]++;
			if (!iterator.hasNext()) {
				throw new StatementParseException("Line " + lineRef[0] + ": Missing Mercado Pago summary values row");
			}
			CSVRecord summaryValues = iterator.next();
			lineRef[0] = Math.max(lineRef[0], parser.getCurrentLineNumber());
			CsvParsingUtils.requireColumnCount(summaryValues, SUMMARY_COLUMN_COUNT, lineRef[0]);
			finalBalance = CsvParsingUtils.parseSignedAmount(summaryValues.get(3), lineRef[0]);

			CSVRecord transactionHeader = nextNonBlankRecord(iterator, parser, lineRef);
			if (transactionHeader == null) {
				throw new StatementParseException(
						"Line " + lineRef[0] + ": Missing Mercado Pago transaction header"
				);
			}
			if (!CsvParsingUtils.matchesHeader(transactionHeader, TRANSACTION_HEADER)) {
				throw new StatementParseException("Line " + lineRef[0] + ": Invalid Mercado Pago transaction header");
			}

			while (true) {
				lineRef[0]++;
				if (!iterator.hasNext()) {
					break;
				}
				CSVRecord record = iterator.next();
				lineRef[0] = Math.max(lineRef[0], parser.getCurrentLineNumber());
				if (CsvParsingUtils.isBlankRecord(record)) {
					continue;
				}
				CsvParsingUtils.requireColumnCount(record, TRANSACTION_COLUMN_COUNT, lineRef[0]);

				LocalDate date = CsvParsingUtils.parseDate(record.get(0), DATE_FORMATTER, lineRef[0]);
				String description = CsvParsingUtils.requireDescription(record.get(1), lineRef[0]);
				String externalId = CsvParsingUtils.requireNonBlank(record.get(2), "REFERENCE_ID", lineRef[0]);
				BigDecimal rawSignedAmount = CsvParsingUtils.parseNonZeroAmount(record.get(3), lineRef[0]);

				if (maxReleaseDate == null || date.isAfter(maxReleaseDate)) {
					maxReleaseDate = date;
				}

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
			throw CsvParsingUtils.wrapCsvException(ex, lineRef[0]);
		}

		ParsedBalanceSnapshot snapshot = transactions.isEmpty()
				? null
				: new ParsedBalanceSnapshot(maxReleaseDate, finalBalance);

		return new ParsedStatement(format(), transactions, snapshot);
	}

	private CSVRecord nextNonBlankRecord(Iterator<CSVRecord> iterator, CSVParser parser, long[] lineRef) {
		while (true) {
			lineRef[0]++;
			if (!iterator.hasNext()) {
				return null;
			}
			CSVRecord record = iterator.next();
			lineRef[0] = Math.max(lineRef[0], parser.getCurrentLineNumber());
			if (!CsvParsingUtils.isBlankRecord(record)) {
				return record;
			}
		}
	}

	private TransactionType classify(String description, BigDecimal rawSignedAmount) {
		if (CsvParsingUtils.containsIgnoreCase(description, "cofrinho")) {
			return TransactionType.SAVING;
		}
		if (CsvParsingUtils.containsIgnoreCase(description, "pagamento de fatura")) {
			return TransactionType.TRANSFER;
		}
		return rawSignedAmount.signum() > 0 ? TransactionType.INCOME : TransactionType.EXPENSE;
	}

}
