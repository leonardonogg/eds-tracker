package com.edstracker.importer.dto;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;

import com.edstracker.importer.parser.StatementFormat;
import org.jspecify.annotations.Nullable;

public record ImportResponse(
		Long accountId,
		StatementFormat detectedFormat,
		int totalRows,
		int importedCount,
		int skippedDuplicatesCount,
		boolean balanceSnapshotUpdated,
		@Nullable DetectedBalanceSnapshot detectedBalanceSnapshot
) {

	public record DetectedBalanceSnapshot(
			BigDecimal balance,
			LocalDate asOfDate
	) {

		private static final BigDecimal ZERO = new BigDecimal("0.00");

		public static DetectedBalanceSnapshot from(ParsedBalanceSnapshot snapshot) {
			BigDecimal raw = snapshot.balance();
			BigDecimal normalized = raw.signum() == 0
					? ZERO
					: raw.setScale(2, RoundingMode.UNNECESSARY);
			return new DetectedBalanceSnapshot(normalized, snapshot.asOfDate());
		}

	}

}
