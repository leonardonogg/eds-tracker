package com.edstracker.transaction;

import com.edstracker.transaction.dto.TransactionFilter;
import com.edstracker.transaction.dto.TransactionSummaryResponse;

public interface TransactionRepositoryCustom {

	TransactionSummaryResponse summarize(TransactionFilter filter);

}
