package com.edstracker.importer.parser;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import com.edstracker.account.AccountType;
import com.edstracker.importer.dto.ParsedStatement;
import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.transaction.TransactionDirection;
import com.edstracker.transaction.TransactionType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NubankCreditCardCsvParserTest {

	private final NubankCreditCardCsvParser parser = new NubankCreditCardCsvParser();

	@Test
	void metadataMatchesSpec() {
		assertThat(parser.format()).isEqualTo(StatementFormat.NUBANK_CREDIT_CARD);
		assertThat(parser.supportedAccountType()).isEqualTo(AccountType.CREDIT_CARD);
	}

	@Test
	void supportsOnlyNubankCreditCardHeader() throws IOException {
		byte[] creditCard = loadFixture("fixtures/nubank-credit-card-sample.csv");
		byte[] withBom = ("\uFEFF" + new String(creditCard, StandardCharsets.UTF_8))
				.getBytes(StandardCharsets.UTF_8);
		byte[] checking = loadFixture("fixtures/nubank-checking-sample.csv");
		byte[] mercadoPago = loadFixture("fixtures/mercado-pago-checking-sample.csv");

		assertThat(parser.supports(creditCard)).isTrue();
		assertThat(parser.supports(withBom)).isTrue();
		assertThat(parser.supports(checking)).isFalse();
		assertThat(parser.supports(mercadoPago)).isFalse();
		assertThat(parser.supports(new byte[0])).isFalse();
		assertThat(parser.supports("a,b,c\n1,2,3\n".getBytes(StandardCharsets.UTF_8))).isFalse();
	}

	@Test
	void parsesFixtureWithInstallmentsSpacedNegativeRefundAndPayment() throws IOException {
		ParsedStatement statement = parser.parse(loadFixture("fixtures/nubank-credit-card-sample.csv"));

		assertThat(statement.format()).isEqualTo(StatementFormat.NUBANK_CREDIT_CARD);
		assertThat(statement.balanceSnapshot()).isNull();
		assertThat(statement.transactions()).hasSize(5);

		assertThat(statement.transactions().get(0)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 2),
				"Cafe Exemplo",
				new BigDecimal("24.50"),
				new BigDecimal("24.50"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null
		));
		assertThat(statement.transactions().get(1)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 2),
				"Cafe Exemplo",
				new BigDecimal("24.50"),
				new BigDecimal("24.50"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null
		));
		assertThat(statement.transactions().get(2)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 4),
				"Loja Digital - Parcela 1/3",
				new BigDecimal("1250.00"),
				new BigDecimal("1250.00"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				null
		));
		assertThat(statement.transactions().get(3)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 6),
				"Estorno Loja Exemplo",
				new BigDecimal("16.24"),
				new BigDecimal("-16.24"),
				TransactionType.REFUND,
				TransactionDirection.INFLOW,
				null
		));
		assertThat(statement.transactions().get(4)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 8),
				"Pagamento recebido",
				new BigDecimal("820.50"),
				new BigDecimal("-820.50"),
				TransactionType.TRANSFER,
				TransactionDirection.INFLOW,
				null
		));
	}

	@Test
	void supportsUsDecimalFallbackAndQuotedTitleWithComma() {
		String csv = """
				date,title,amount
				2026-11-10,"Mercado, Bairro",50.00
				2026-11-11,Desconto loja,-16.24
				""";

		ParsedStatement statement = parser.parse(csv.getBytes(StandardCharsets.UTF_8));

		assertThat(statement.transactions()).containsExactly(
				new ParsedTransaction(
						LocalDate.of(2026, 11, 10),
						"Mercado, Bairro",
						new BigDecimal("50.00"),
						new BigDecimal("50.00"),
						TransactionType.EXPENSE,
						TransactionDirection.OUTFLOW,
						null
				),
				new ParsedTransaction(
						LocalDate.of(2026, 11, 11),
						"Desconto loja",
						new BigDecimal("16.24"),
						new BigDecimal("-16.24"),
						TransactionType.REFUND,
						TransactionDirection.INFLOW,
						null
				)
		);
	}

	@Test
	void returnsEmptyListWhenFileHasOnlyHeader() {
		ParsedStatement statement = parser.parse("date,title,amount\n".getBytes(StandardCharsets.UTF_8));

		assertThat(statement.transactions()).isEmpty();
		assertThat(statement.balanceSnapshot()).isNull();
	}

	@Test
	void reportsExactLineNumbersForMalformedRows() {
		String badAmount = "date,title,amount\n2026-11-01,Valid,\"10,00\"\n2026-11-02,Bad,\"xyz\"";
		assertThatThrownBy(() -> parser.parse(badAmount.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 3");

		String zeroAmount = "date,title,amount\n2026-11-01,Zero,\"0,00\"\n";
		assertThatThrownBy(() -> parser.parse(zeroAmount.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2")
				.hasMessageContaining("zero");

		String badDate = "date,title,amount\n2026-02-30,Bad date,\"10,00\"\n";
		assertThatThrownBy(() -> parser.parse(badDate.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2");

		String badColumns = "date,title,amount\n2026-11-01,Missing amount\n";
		assertThatThrownBy(() -> parser.parse(badColumns.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2");

		String unclosedQuote = "date,title,amount\n"
				+ "2026-11-01,Valid,\"10,00\"\n"
				+ "2026-11-02,\"Unclosed,\"20,00";
		assertThatThrownBy(() -> parser.parse(unclosedQuote.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 3");

		String afterBlankLine = "date,title,amount\n"
				+ "2026-11-01,Valid,\"10,00\"\n"
				+ "\n"
				+ "2026-11-02,Bad,\"abc\"\n";
		assertThatThrownBy(() -> parser.parse(afterBlankLine.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 4");
	}

	private byte[] loadFixture(String path) throws IOException {
		try (InputStream is = getClass().getClassLoader().getResourceAsStream(path)) {
			assertThat(is).as("Fixture not found: %s", path).isNotNull();
			return is.readAllBytes();
		}
	}

}
