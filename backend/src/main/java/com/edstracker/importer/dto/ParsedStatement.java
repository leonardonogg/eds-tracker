package com.edstracker.importer.dto;

import java.util.List;
import java.util.Objects;

import com.edstracker.importer.parser.StatementFormat;
import org.jspecify.annotations.Nullable;

public record ParsedStatement(
		StatementFormat format,
		List<ParsedTransaction> transactions,
		@Nullable ParsedBalanceSnapshot balanceSnapshot
) {

	public ParsedStatement {
		Objects.requireNonNull(format, "format must not be null");
		transactions = List.copyOf(Objects.requireNonNull(transactions, "transactions must not be null"));
	}

}
