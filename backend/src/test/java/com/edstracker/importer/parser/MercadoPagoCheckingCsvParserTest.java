package com.edstracker.importer.parser;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import com.edstracker.account.AccountType;
import com.edstracker.importer.dto.ParsedBalanceSnapshot;
import com.edstracker.importer.dto.ParsedStatement;
import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MercadoPagoCheckingCsvParserTest {

	private final MercadoPagoCheckingCsvParser parser = new MercadoPagoCheckingCsvParser();

	@Test
	void metadataMatchesSpec() {
		assertThat(parser.format()).isEqualTo(StatementFormat.MERCADO_PAGO_CHECKING);
		assertThat(parser.supportedAccountType()).isEqualTo(AccountType.CHECKING);
	}

	@Test
	void supportsOnlyMercadoPagoCheckingFormat() throws IOException {
		byte[] mercadoPago = loadFixture("fixtures/mercado-pago-checking-sample.csv");
		byte[] withBomAndCrlf = ("\uFEFF" + new String(mercadoPago, StandardCharsets.UTF_8)
				.replace("\r\n", "\n")
				.replace("\n", "\r\n"))
				.getBytes(StandardCharsets.UTF_8);
		byte[] checking = loadFixture("fixtures/nubank-checking-sample.csv");
		byte[] creditCard = loadFixture("fixtures/nubank-credit-card-sample.csv");
		byte[] preambleOnly = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				0,00;0,00;0,00;0,00
				""".getBytes(StandardCharsets.UTF_8);

		assertThat(parser.supports(mercadoPago)).isTrue();
		assertThat(parser.supports(withBomAndCrlf)).isTrue();
		assertThat(parser.supports(checking)).isFalse();
		assertThat(parser.supports(creditCard)).isFalse();
		assertThat(parser.supports(preambleOnly)).isFalse();
		assertThat(parser.supports(new byte[0])).isFalse();
	}

	@Test
	void parsesFixtureWithClassificationsAndFinalBalanceSnapshot() throws IOException {
		ParsedStatement statement = parser.parse(loadFixture("fixtures/mercado-pago-checking-sample.csv"));

		assertThat(statement.format()).isEqualTo(StatementFormat.MERCADO_PAGO_CHECKING);
		assertThat(statement.balanceSnapshot()).isEqualTo(
				new ParsedBalanceSnapshot(LocalDate.of(2026, 11, 10), new BigDecimal("350.00"))
		);
		assertThat(statement.transactions()).containsExactly(
				new ParsedTransaction(
						LocalDate.of(2026, 11, 2),
						"Pix recebido Maria Silva",
						new BigDecimal("1000.00"),
						new BigDecimal("1000.00"),
						TransactionType.INCOME,
						TransactionDirection.INFLOW,
						"900000000001"
				),
				new ParsedTransaction(
						LocalDate.of(2026, 11, 4),
						"Dinheiro reservado Cofrinho",
						new BigDecimal("250.00"),
						new BigDecimal("-250.00"),
						TransactionType.SAVING,
						TransactionDirection.OUTFLOW,
						"900000000002"
				),
				new ParsedTransaction(
						LocalDate.of(2026, 11, 6),
						"Dinheiro retirado Cofrinho",
						new BigDecimal("50.00"),
						new BigDecimal("50.00"),
						TransactionType.SAVING,
						TransactionDirection.INFLOW,
						"900000000003"
				),
				new ParsedTransaction(
						LocalDate.of(2026, 11, 8),
						"Pagamento de fatura Cartão",
						new BigDecimal("400.00"),
						new BigDecimal("-400.00"),
						TransactionType.TRANSFER,
						TransactionDirection.OUTFLOW,
						"900000000004"
				),
				new ParsedTransaction(
						LocalDate.of(2026, 11, 10),
						"Pagamento com Pix MERCADO EXEMPLO",
						new BigDecimal("150.00"),
						new BigDecimal("-150.00"),
						TransactionType.EXPENSE,
						TransactionDirection.OUTFLOW,
						"900000000005"
				)
		);
	}

	@Test
	void usesMaxReleaseDateAndAllowsZeroOrNegativeFinalBalance() {
		String outOfOrderWithNegativeBalance = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				0,00;100,00;-150,00;-50,00

				RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
				15-11-2026;Pix recebido;ref-1;100,00;100,00
				05-11-2026;Pix enviado;ref-2;-150,00;-50,00
				""";
		ParsedStatement negative = parser.parse(outOfOrderWithNegativeBalance.getBytes(StandardCharsets.UTF_8));
		assertThat(negative.balanceSnapshot()).isEqualTo(
				new ParsedBalanceSnapshot(LocalDate.of(2026, 11, 15), new BigDecimal("-50.00"))
		);

		String zeroBalance = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				0,00;20,00;-20,00;0,00

				RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
				10-11-2026;Pix recebido;ref-3;20,00;20,00
				10-11-2026;Pix enviado;ref-4;-20,00;0,00
				""";
		ParsedStatement zero = parser.parse(zeroBalance.getBytes(StandardCharsets.UTF_8));
		assertThat(zero.balanceSnapshot()).isEqualTo(
				new ParsedBalanceSnapshot(LocalDate.of(2026, 11, 10), new BigDecimal("0.00"))
		);
	}

	@Test
	void returnsEmptyListAndNullSnapshotWhenNoTransactionRowsExist() {
		String csv = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				100,00;0,00;0,00;100,00

				RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
				""";

		ParsedStatement statement = parser.parse(csv.getBytes(StandardCharsets.UTF_8));

		assertThat(statement.transactions()).isEmpty();
		assertThat(statement.balanceSnapshot()).isNull();
	}

	@Test
	void reportsExactLineNumbersForMalformedSummaryAndTransactionRows() {
		String badFinalBalance = """
				INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
				0,00;0,00;0,00;not-a-number

				RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
				""";
		assertThatThrownBy(() -> parser.parse(badFinalBalance.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2");

		String badTransactionRow = "INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE\n"
				+ "0,00;50,00;0,00;50,00\n"
				+ "\n"
				+ "RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE\n"
				+ "01-11-2026;Pix recebido;ref-1;50,00;50,00\n"
				+ "02-11-2026;Pix invalido;ref-2;abc;50,00";
		assertThatThrownBy(() -> parser.parse(badTransactionRow.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 6");

		String unclosedQuote = "INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE\n"
				+ "0,00;50,00;0,00;50,00\n"
				+ "\n"
				+ "RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE\n"
				+ "01-11-2026;Pix recebido;ref-1;50,00;50,00\n"
				+ "02-11-2026;\"Unclosed;ref-2;10,00;60,00";
		assertThatThrownBy(() -> parser.parse(unclosedQuote.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 6");
	}

	private byte[] loadFixture(String path) throws IOException {
		try (InputStream is = getClass().getClassLoader().getResourceAsStream(path)) {
			assertThat(is).as("Fixture not found: %s", path).isNotNull();
			return is.readAllBytes();
		}
	}

}
