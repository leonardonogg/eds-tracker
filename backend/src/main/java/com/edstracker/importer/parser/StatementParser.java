package com.edstracker.importer.parser;

import com.edstracker.account.AccountType;
import com.edstracker.importer.dto.ParsedStatement;

public interface StatementParser {

	StatementFormat format();

	AccountType supportedAccountType();

	boolean supports(byte[] content);

	ParsedStatement parse(byte[] content);

}
