package com.edstracker.importer.dto;

import com.edstracker.importer.parser.StatementFormat;

public record ImportResponse(
		Long accountId,
		StatementFormat detectedFormat,
		int totalRows,
		int importedCount,
		int skippedDuplicatesCount,
		boolean balanceSnapshotUpdated
) {
}
