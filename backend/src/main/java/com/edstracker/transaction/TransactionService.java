package com.edstracker.transaction;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import com.edstracker.account.Account;
import com.edstracker.account.AccountRepository;
import com.edstracker.category.Category;
import com.edstracker.category.CategoryRepository;
import com.edstracker.common.dto.PageResponse;
import com.edstracker.common.exception.BadRequestException;
import com.edstracker.common.exception.ResourceNotFoundException;
import com.edstracker.transaction.dto.BulkDeleteTransactionsRequest;
import com.edstracker.transaction.dto.BulkOperationResponse;
import com.edstracker.transaction.dto.BulkUpdateCategoryRequest;
import com.edstracker.transaction.dto.TransactionFilter;
import com.edstracker.transaction.dto.TransactionRequest;
import com.edstracker.transaction.dto.TransactionResponse;
import com.edstracker.transaction.dto.TransactionSummaryResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class TransactionService {

	private static final Set<String> ALLOWED_SORT_FIELDS = Set.of(
			"id",
			"transactionDate",
			"amount",
			"description",
			"type",
			"direction",
			"createdAt",
			"updatedAt"
	);

	private static final Sort DEFAULT_SORT = Sort.by(
			Sort.Order.desc("transactionDate"),
			Sort.Order.desc("id")
	);

	private final TransactionRepository transactionRepository;
	private final AccountRepository accountRepository;
	private final CategoryRepository categoryRepository;

	public TransactionService(
			TransactionRepository transactionRepository,
			AccountRepository accountRepository,
			CategoryRepository categoryRepository
	) {
		this.transactionRepository = transactionRepository;
		this.accountRepository = accountRepository;
		this.categoryRepository = categoryRepository;
	}

	public PageResponse<TransactionResponse> findAll(TransactionFilter filter, Pageable pageable) {
		validateFilter(filter);
		Pageable effectivePageable = normalizePageable(pageable);

		Page<TransactionResponse> page = transactionRepository
				.findAll(TransactionSpecifications.withFilter(filter), effectivePageable)
				.map(TransactionResponse::from);

		return PageResponse.from(page);
	}

	public TransactionSummaryResponse summarize(TransactionFilter filter) {
		validateFilter(filter);
		return transactionRepository.summarize(filter);
	}

	public TransactionResponse findById(Long id) {
		return TransactionResponse.from(findTransactionWithDetailsOrThrow(id));
	}

	@Transactional
	public TransactionResponse create(TransactionRequest request) {
		validateTypeAndDirection(request.type(), request.direction());
		Account account = findAccountOrThrow(request.accountId());
		Category category = findCategoryOrNull(request.categoryId());
		BigDecimal amount = normalizeAmount(request.amount());

		Transaction transaction = new Transaction(
				account,
				category,
				request.transactionDate(),
				request.description(),
				amount,
				request.type(),
				request.direction(),
				null,
				null
		);

		return TransactionResponse.from(transactionRepository.save(transaction));
	}

	@Transactional
	public TransactionResponse update(Long id, TransactionRequest request) {
		Transaction transaction = findTransactionWithDetailsOrThrow(id);
		if (transaction.getFingerprint() != null && !transaction.getAccount().getId().equals(request.accountId())) {
			throw new BadRequestException("Cannot change account of an imported transaction");
		}
		validateTypeAndDirection(request.type(), request.direction());
		Account account = findAccountOrThrow(request.accountId());
		Category category = findCategoryOrNull(request.categoryId());
		BigDecimal amount = normalizeAmount(request.amount());

		transaction.setAccount(account);
		transaction.setCategory(category);
		transaction.setTransactionDate(request.transactionDate());
		transaction.setDescription(request.description());
		transaction.setAmount(amount);
		transaction.setType(request.type());
		transaction.setDirection(request.direction());

		return TransactionResponse.from(transactionRepository.saveAndFlush(transaction));
	}

	@Transactional
	public void delete(Long id) {
		Transaction transaction = transactionRepository.findById(id)
				.orElseThrow(() -> new ResourceNotFoundException("Transaction " + id + " not found"));
		transactionRepository.delete(transaction);
	}

	@Transactional
	public BulkOperationResponse bulkUpdateCategory(BulkUpdateCategoryRequest request) {
		Set<Long> uniqueIds = new LinkedHashSet<>(request.ids());
		Category category = findCategoryOrNull(request.categoryId());
		int affectedCount = transactionRepository.updateCategoryByIdIn(category, uniqueIds);
		if (affectedCount != uniqueIds.size()) {
			throw new ResourceNotFoundException("One or more transactions were not found");
		}
		return new BulkOperationResponse(affectedCount);
	}

	@Transactional
	public BulkOperationResponse bulkDelete(BulkDeleteTransactionsRequest request) {
		Set<Long> uniqueIds = new LinkedHashSet<>(request.ids());
		int affectedCount = transactionRepository.deleteByIdIn(uniqueIds);
		if (affectedCount != uniqueIds.size()) {
			throw new ResourceNotFoundException("One or more transactions were not found");
		}
		return new BulkOperationResponse(affectedCount);
	}

	private void validateFilter(TransactionFilter filter) {
		if (filter.accountId() != null && filter.accountIds() != null && !filter.accountIds().isEmpty()) {
			throw new BadRequestException("Cannot filter by both accountId and accountIds");
		}
		if (filter.startDate() != null && filter.endDate() != null && filter.startDate().isAfter(filter.endDate())) {
			throw new BadRequestException("startDate must not be after endDate");
		}
		if (Boolean.TRUE.equals(filter.uncategorized()) && filter.categoryId() != null) {
			throw new BadRequestException("Cannot filter by both categoryId and uncategorized=true");
		}
	}

	private Pageable normalizePageable(Pageable pageable) {
		Sort sort = pageable.getSort();
		for (Sort.Order order : sort) {
			if (!ALLOWED_SORT_FIELDS.contains(order.getProperty())) {
				throw new BadRequestException("Invalid sort property: " + order.getProperty());
			}
		}

		Sort normalizedSort;
		if (sort.isUnsorted()) {
			normalizedSort = DEFAULT_SORT;
		}
		else if (sort.getOrderFor("id") == null) {
			List<Sort.Order> orders = new ArrayList<>();
			sort.forEach(orders::add);
			orders.add(Sort.Order.desc("id"));
			normalizedSort = Sort.by(orders);
		}
		else {
			normalizedSort = sort;
		}

		return PageRequest.of(pageable.getPageNumber(), pageable.getPageSize(), normalizedSort);
	}

	private void validateTypeAndDirection(TransactionType type, TransactionDirection direction) {
		boolean valid = switch (type) {
			case INCOME, REFUND -> direction == TransactionDirection.INFLOW;
			case EXPENSE -> direction == TransactionDirection.OUTFLOW;
			case TRANSFER, SAVING -> true;
		};
		if (!valid) {
			throw new BadRequestException(
					"Transaction type " + type + " is incompatible with direction " + direction
			);
		}
	}

	private BigDecimal normalizeAmount(BigDecimal amount) {
		return amount.setScale(2, RoundingMode.UNNECESSARY);
	}

	private Transaction findTransactionWithDetailsOrThrow(Long id) {
		return transactionRepository.findWithDetailsById(id)
				.orElseThrow(() -> new ResourceNotFoundException("Transaction " + id + " not found"));
	}

	private Account findAccountOrThrow(Long accountId) {
		return accountRepository.findById(accountId)
				.orElseThrow(() -> new ResourceNotFoundException("Account " + accountId + " not found"));
	}

	private Category findCategoryOrNull(Long categoryId) {
		if (categoryId == null) {
			return null;
		}
		return categoryRepository.findById(categoryId)
				.orElseThrow(() -> new ResourceNotFoundException("Category " + categoryId + " not found"));
	}

}
