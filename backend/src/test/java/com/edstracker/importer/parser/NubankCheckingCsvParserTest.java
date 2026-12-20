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

class NubankCheckingCsvParserTest {

	private final NubankCheckingCsvParser parser = new NubankCheckingCsvParser();

	@Test
	void metadataMatchesSpec() {
		assertThat(parser.format()).isEqualTo(StatementFormat.NUBANK_CHECKING);
		assertThat(parser.supportedAccountType()).isEqualTo(AccountType.CHECKING);
	}

	@Test
	void supportsOnlyNubankCheckingHeader() throws IOException {
		byte[] checking = loadFixture("fixtures/nubank-checking-sample.csv");
		byte[] checkingWithBomAndCrlf = ("\uFEFF" + new String(checking, StandardCharsets.UTF_8)
				.replace("\r\n", "\n")
				.replace("\n", "\r\n"))
				.getBytes(StandardCharsets.UTF_8);
		byte[] creditCard = loadFixture("fixtures/nubank-credit-card-sample.csv");
		byte[] mercadoPago = loadFixture("fixtures/mercado-pago-checking-sample.csv");

		assertThat(parser.supports(checking)).isTrue();
		assertThat(parser.supports(checkingWithBomAndCrlf)).isTrue();
		assertThat(parser.supports(creditCard)).isFalse();
		assertThat(parser.supports(mercadoPago)).isFalse();
		assertThat(parser.supports("foo,bar\n1,2\n".getBytes(StandardCharsets.UTF_8))).isFalse();
		assertThat(parser.supports(new byte[0])).isFalse();
		assertThat(parser.supports(new byte[] {0, 1, 2, 3})).isFalse();
	}

	@Test
	void parsesFixtureWithExpectedClassificationsAndExternalIds() throws IOException {
		ParsedStatement statement = parser.parse(loadFixture("fixtures/nubank-checking-sample.csv"));

		assertThat(statement.format()).isEqualTo(StatementFormat.NUBANK_CHECKING);
		assertThat(statement.balanceSnapshot()).isNull();
		assertThat(statement.transactions()).hasSize(5);

		assertThat(statement.transactions().get(0)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 1),
				"Transferência recebida pelo Pix - ACME CORP LTDA",
				new BigDecimal("2500.00"),
				new BigDecimal("2500.00"),
				TransactionType.INCOME,
				TransactionDirection.INFLOW,
				"11111111-1111-4111-8111-111111111101"
		));
		assertThat(statement.transactions().get(1)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 3),
				"Compra no débito - PADARIA EXEMPLO",
				new BigDecimal("45.90"),
				new BigDecimal("-45.90"),
				TransactionType.EXPENSE,
				TransactionDirection.OUTFLOW,
				"11111111-1111-4111-8111-111111111102"
		));
		assertThat(statement.transactions().get(2)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 5),
				"Pagamento de fatura",
				new BigDecimal("820.50"),
				new BigDecimal("-820.50"),
				TransactionType.TRANSFER,
				TransactionDirection.OUTFLOW,
				"11111111-1111-4111-8111-111111111103"
		));
		assertThat(statement.transactions().get(3)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 6),
				"Aplicação RDB",
				new BigDecimal("300.00"),
				new BigDecimal("-300.00"),
				TransactionType.SAVING,
				TransactionDirection.OUTFLOW,
				"11111111-1111-4111-8111-111111111104"
		));
		assertThat(statement.transactions().get(4)).isEqualTo(new ParsedTransaction(
				LocalDate.of(2026, 11, 8),
				"Resgate RDB",
				new BigDecimal("100.00"),
				new BigDecimal("100.00"),
				TransactionType.SAVING,
				TransactionDirection.INFLOW,
				"11111111-1111-4111-8111-111111111105"
		));
	}

	@Test
	void classifiesAllSavingKeywordsAndDoesNotApplyRefundHeuristicOnChecking() {
		String csv = """
				Data,Valor,Identificador,Descrição
				01/11/2026,-50.00,ext-1,Dinheiro guardado
				02/11/2026,-25.00,ext-2,Transferência para cofrinho
				03/11/2026,15.00,ext-3,Resgate da Caixinha
				04/11/2026,40.00,ext-4,Estorno loja exemplo
				""";

		ParsedStatement statement = parser.parse(csv.getBytes(StandardCharsets.UTF_8));

		assertThat(statement.transactions()).extracting(ParsedTransaction::type)
				.containsExactly(
						TransactionType.SAVING,
						TransactionType.SAVING,
						TransactionType.SAVING,
						TransactionType.INCOME
				);
		assertThat(statement.transactions()).extracting(ParsedTransaction::direction)
				.containsExactly(
						TransactionDirection.OUTFLOW,
						TransactionDirection.OUTFLOW,
						TransactionDirection.INFLOW,
						TransactionDirection.INFLOW
				);
	}

	@Test
	void returnsEmptyListWhenFileHasOnlyHeader() {
		ParsedStatement statement = parser.parse("Data,Valor,Identificador,Descrição\n".getBytes(StandardCharsets.UTF_8));

		assertThat(statement.transactions()).isEmpty();
		assertThat(statement.balanceSnapshot()).isNull();
	}

	@Test
	void reportsExactLineNumbersForMalformedRowsIncludingNoTrailingNewline() {
		String badAmountNoTrailingNewline = "Data,Valor,Identificador,Descrição\n"
				+ "01/11/2026,10.00,ext-1,Valid\n"
				+ "02/11/2026,abc,ext-2,Bad amount";
		assertThatThrownBy(() -> parser.parse(badAmountNoTrailingNewline.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 3");

		String badDate = "Data,Valor,Identificador,Descrição\n31/02/2026,10.00,ext-1,Bad date\n";
		assertThatThrownBy(() -> parser.parse(badDate.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2");

		String badColumnCount = "Data,Valor,Identificador,Descrição\n01/11/2026,10.00,ext-1\n";
		assertThatThrownBy(() -> parser.parse(badColumnCount.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2");

		String blankExternalId = "Data,Valor,Identificador,Descrição\n01/11/2026,10.00, ,Missing id\n";
		assertThatThrownBy(() -> parser.parse(blankExternalId.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 2")
				.hasMessageContaining("Identificador");

		String unclosedQuote = "Data,Valor,Identificador,Descrição\n"
				+ "01/11/2026,10.00,ext-1,Valid\n"
				+ "02/11/2026,20.00,ext-2,\"Unclosed";
		assertThatThrownBy(() -> parser.parse(unclosedQuote.getBytes(StandardCharsets.UTF_8)))
				.isInstanceOf(StatementParseException.class)
				.hasMessageContaining("Line 3");
	}

	private byte[] loadFixture(String path) throws IOException {
		try (InputStream is = getClass().getClassLoader().getResourceAsStream(path)) {
			assertThat(is).as("Fixture not found: %s", path).isNotNull();
			return is.readAllBytes();
		}
	}

}
