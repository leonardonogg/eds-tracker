package com.edstracker.account;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

import com.edstracker.account.dto.AccountBalanceResponse;
import com.edstracker.account.dto.BalanceSnapshotResponse;
import com.edstracker.account.dto.CreateBalanceSnapshotRequest;
import com.edstracker.common.exception.ResourceNotFoundException;
import com.edstracker.transaction.TransactionRepository;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class AccountBalanceService {

	private static final BigDecimal ZERO = new BigDecimal("0.00");

	private final AccountRepository accountRepository;
	private final AccountBalanceSnapshotRepository snapshotRepository;
	private final TransactionRepository transactionRepository;

	public AccountBalanceService(
			AccountRepository accountRepository,
			AccountBalanceSnapshotRepository snapshotRepository,
			TransactionRepository transactionRepository
	) {
		this.accountRepository = accountRepository;
		this.snapshotRepository = snapshotRepository;
		this.transactionRepository = transactionRepository;
	}

	public List<BalanceSnapshotResponse> listSnapshots(Long accountId) {
		findAccountOrThrow(accountId);
		return snapshotRepository.findAllByAccountIdOrdered(accountId).stream()
				.map(BalanceSnapshotResponse::from)
				.toList();
	}

	@Transactional
	public SnapshotUpsertResult upsertSnapshot(Long accountId, CreateBalanceSnapshotRequest request) {
		BalanceSnapshotSource resolvedSource = request.source() != null
				? request.source()
				: BalanceSnapshotSource.MANUAL;
		return upsert(accountId, request.balance(), request.asOfDate(), resolvedSource);
	}

	@Transactional
	public BalanceSnapshotResponse upsertSnapshot(
			Long accountId,
			BigDecimal balance,
			LocalDate asOfDate,
			BalanceSnapshotSource source
	) {
		return upsert(accountId, balance, asOfDate, source).snapshot();
	}

	@Transactional
	public void deleteSnapshot(Long accountId, Long snapshotId) {
		findAccountOrThrow(accountId);
		AccountBalanceSnapshot snapshot = snapshotRepository.findByIdAndAccountId(snapshotId, accountId)
				.orElseThrow(() -> new ResourceNotFoundException(
						"Balance snapshot " + snapshotId + " not found for account " + accountId
				));
		snapshotRepository.delete(snapshot);
	}

	public AccountBalanceResponse getBalance(Long accountId) {
		findAccountOrThrow(accountId);
		Optional<AccountBalanceSnapshot> latestOpt = snapshotRepository.findLatestByAccountId(accountId);

		if (latestOpt.isEmpty()) {
			BigDecimal estimatedCurrentBalance = zeroIfNull(
					transactionRepository.sumSignedAmountByAccountId(accountId)
			);
			return new AccountBalanceResponse(accountId, null, null, null, null, estimatedCurrentBalance);
		}

		AccountBalanceSnapshot latest = latestOpt.get();
		BigDecimal snapshotBalance = scaleMonetary(latest.getBalance());
		BigDecimal trackedUpTo = zeroIfNull(
				transactionRepository.sumSignedAmountByAccountIdOnOrBefore(accountId, latest.getAsOfDate())
		);
		BigDecimal untrackedDifference = scaleMonetary(snapshotBalance.subtract(trackedUpTo));
		BigDecimal trackedAfter = zeroIfNull(
				transactionRepository.sumSignedAmountByAccountIdAfter(accountId, latest.getAsOfDate())
		);
		BigDecimal estimatedCurrentBalance = scaleMonetary(snapshotBalance.add(trackedAfter));

		return new AccountBalanceResponse(
				accountId,
				BalanceSnapshotResponse.from(latest),
				trackedUpTo,
				untrackedDifference,
				trackedAfter,
				estimatedCurrentBalance
		);
	}

	private SnapshotUpsertResult upsert(
			Long accountId,
			BigDecimal balance,
			LocalDate asOfDate,
			BalanceSnapshotSource source
	) {
		Objects.requireNonNull(balance, "balance must not be null");
		Objects.requireNonNull(asOfDate, "asOfDate must not be null");
		Objects.requireNonNull(source, "source must not be null");
		Account account = findAccountOrThrow(accountId);
		BigDecimal normalizedBalance = scaleMonetary(balance);

		Optional<AccountBalanceSnapshot> existingOpt = snapshotRepository
				.findByAccountIdAndAsOfDateAndSource(accountId, asOfDate, source);

		if (existingOpt.isPresent()) {
			AccountBalanceSnapshot existing = existingOpt.get();
			existing.setBalance(normalizedBalance);
			AccountBalanceSnapshot saved = snapshotRepository.saveAndFlush(existing);
			return new SnapshotUpsertResult(BalanceSnapshotResponse.from(saved), false);
		}

		AccountBalanceSnapshot created = snapshotRepository.save(
				new AccountBalanceSnapshot(account, normalizedBalance, asOfDate, source)
		);
		return new SnapshotUpsertResult(BalanceSnapshotResponse.from(created), true);
	}

	private BigDecimal zeroIfNull(@Nullable BigDecimal value) {
		if (value == null) {
			return ZERO;
		}
		return scaleMonetary(value);
	}

	private BigDecimal scaleMonetary(BigDecimal value) {
		if (value.signum() == 0) {
			return ZERO;
		}
		return value.setScale(2, RoundingMode.UNNECESSARY);
	}

	private Account findAccountOrThrow(Long accountId) {
		return accountRepository.findById(accountId)
				.orElseThrow(() -> new ResourceNotFoundException("Account " + accountId + " not found"));
	}

	public record SnapshotUpsertResult(BalanceSnapshotResponse snapshot, boolean created) {
	}

}
