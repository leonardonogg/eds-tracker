package com.edstracker.importer;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.edstracker.account.Account;
import com.edstracker.account.AccountBalanceService;
import com.edstracker.account.AccountRepository;
import com.edstracker.account.BalanceSnapshotSource;
import com.edstracker.common.exception.BadRequestException;
import com.edstracker.common.exception.ResourceNotFoundException;
import com.edstracker.importer.dto.ImportResponse;
import com.edstracker.importer.dto.ParsedBalanceSnapshot;
import com.edstracker.importer.dto.ParsedStatement;
import com.edstracker.importer.dto.ParsedTransaction;
import com.edstracker.importer.parser.StatementParser;
import com.edstracker.transaction.Transaction;
import com.edstracker.transaction.TransactionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ImportService {

	private static final int MAX_DESCRIPTION_LENGTH = 500;
	private static final int MAX_EXTERNAL_ID_LENGTH = 255;
	private static final BigDecimal MAX_MONETARY_AMOUNT = new BigDecimal("99999999999999999.99");

	private final List<StatementParser> statementParsers;
	private final AccountRepository accountRepository;
	private final TransactionRepository transactionRepository;
	private final AccountBalanceService accountBalanceService;
	private final FingerprintGenerator fingerprintGenerator;

	public ImportService(
			List<StatementParser> statementParsers,
			AccountRepository accountRepository,
			TransactionRepository transactionRepository,
			AccountBalanceService accountBalanceService,
			FingerprintGenerator fingerprintGenerator
	) {
		this.statementParsers = List.copyOf(statementParsers);
		this.accountRepository = accountRepository;
		this.transactionRepository = transactionRepository;
		this.accountBalanceService = accountBalanceService;
		this.fingerprintGenerator = fingerprintGenerator;
	}

	@Transactional
	public ImportResponse importStatement(Long accountId, byte[] content) {
		return importStatement(accountId, content, true);
	}

	@Transactional
	public ImportResponse importStatement(Long accountId, byte[] content, boolean applyBalanceSnapshot) {
		Account account = accountRepository.findById(accountId)
				.orElseThrow(() -> new ResourceNotFoundException("Account " + accountId + " not found"));

		if (content == null || content.length == 0) {
			throw new BadRequestException("Uploaded statement file must not be empty");
		}

		StatementParser parser = detectParser(content);
		if (parser.supportedAccountType() != account.getType()) {
			throw new BadRequestException(
					"Statement format " + parser.format() + " requires a " + parser.supportedAccountType()
							+ " account, but account " + accountId + " is " + account.getType()
			);
		}

		ParsedStatement parsedStatement = parser.parse(content);
		validatePersistenceBounds(parsedStatement);

		List<ParsedTransaction> parsedTransactions = parsedStatement.transactions();
		List<String> fingerprints = fingerprintGenerator.generateAll(accountId, parsedTransactions);

		Set<String> seenFingerprints = fingerprints.isEmpty()
				? new HashSet<>()
				: new HashSet<>(transactionRepository.findExistingFingerprints(accountId, Set.copyOf(fingerprints)));

		List<Transaction> toInsert = new ArrayList<>();
		int skippedDuplicates = 0;

		for (int i = 0; i < parsedTransactions.size(); i++) {
			String fingerprint = fingerprints.get(i);
			if (!seenFingerprints.add(fingerprint)) {
				skippedDuplicates++;
				continue;
			}
			ParsedTransaction tx = parsedTransactions.get(i);
			String externalId = (tx.externalId() == null || tx.externalId().isBlank()) ? null : tx.externalId().trim();
			toInsert.add(new Transaction(
					account,
					null,
					tx.transactionDate(),
					tx.description(),
					tx.amount(),
					tx.type(),
					tx.direction(),
					externalId,
					fingerprint
			));
		}

		if (!toInsert.isEmpty()) {
			transactionRepository.saveAll(toInsert);
		}

		boolean balanceSnapshotUpdated = false;
		ParsedBalanceSnapshot snapshot = parsedStatement.balanceSnapshot();
		ImportResponse.DetectedBalanceSnapshot detectedBalanceSnapshot = null;
		if (snapshot != null) {
			detectedBalanceSnapshot = ImportResponse.DetectedBalanceSnapshot.from(snapshot);
			if (applyBalanceSnapshot) {
				accountBalanceService.upsertSnapshot(
						accountId,
						snapshot.balance(),
						snapshot.asOfDate(),
						BalanceSnapshotSource.STATEMENT
				);
				balanceSnapshotUpdated = true;
			}
		}

		return new ImportResponse(
				accountId,
				parsedStatement.format(),
				parsedTransactions.size(),
				toInsert.size(),
				skippedDuplicates,
				balanceSnapshotUpdated,
				detectedBalanceSnapshot
		);
	}

	private StatementParser detectParser(byte[] content) {
		List<StatementParser> matching = statementParsers.stream()
				.filter(parser -> parser.supports(content))
				.toList();

		if (matching.isEmpty()) {
			throw new BadRequestException("Unsupported or unrecognized statement format");
		}
		if (matching.size() > 1) {
			throw new IllegalStateException("Multiple statement parsers matched the uploaded file");
		}
		return matching.getFirst();
	}

	private void validatePersistenceBounds(ParsedStatement parsedStatement) {
		for (ParsedTransaction tx : parsedStatement.transactions()) {
			if (tx.description().length() > MAX_DESCRIPTION_LENGTH) {
				throw new BadRequestException(
						"Transaction description exceeds maximum length of " + MAX_DESCRIPTION_LENGTH + " characters"
				);
			}
			if (tx.externalId() != null && tx.externalId().trim().length() > MAX_EXTERNAL_ID_LENGTH) {
				throw new BadRequestException(
						"Transaction external ID exceeds maximum length of " + MAX_EXTERNAL_ID_LENGTH + " characters"
				);
			}
			if (tx.amount().compareTo(MAX_MONETARY_AMOUNT) > 0) {
				throw new BadRequestException("Transaction amount exceeds maximum supported precision");
			}
		}

		ParsedBalanceSnapshot snapshot = parsedStatement.balanceSnapshot();
		if (snapshot != null && snapshot.balance().abs().compareTo(MAX_MONETARY_AMOUNT) > 0) {
			throw new BadRequestException("Balance snapshot amount exceeds maximum supported precision");
		}
	}

}
