package com.edstracker.category;

import java.util.List;

import com.edstracker.category.dto.CategoryRequest;
import com.edstracker.category.dto.CategoryResponse;
import com.edstracker.common.exception.ConflictException;
import com.edstracker.common.exception.ResourceNotFoundException;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CategoryService {

	private static final Sort DEFAULT_SORT = Sort.by(
			Sort.Order.asc("name").ignoreCase(),
			Sort.Order.asc("id")
	);

	private final CategoryRepository categoryRepository;

	public CategoryService(CategoryRepository categoryRepository) {
		this.categoryRepository = categoryRepository;
	}

	public List<CategoryResponse> findAll() {
		return categoryRepository.findAll(DEFAULT_SORT).stream()
				.map(CategoryResponse::from)
				.toList();
	}

	@Transactional
	public CategoryResponse create(CategoryRequest request) {
		if (categoryRepository.existsByNameIgnoreCase(request.name())) {
			throw new ConflictException("Category name '" + request.name() + "' already exists");
		}

		Category category = new Category(request.name());
		return CategoryResponse.from(categoryRepository.save(category));
	}

	@Transactional
	public CategoryResponse update(Long id, CategoryRequest request) {
		Category category = findCategoryOrThrow(id);

		if (categoryRepository.existsByNameIgnoreCaseAndIdNot(request.name(), id)) {
			throw new ConflictException("Category name '" + request.name() + "' already exists");
		}

		category.setName(request.name());
		return CategoryResponse.from(categoryRepository.saveAndFlush(category));
	}

	@Transactional
	public void delete(Long id) {
		Category category = findCategoryOrThrow(id);
		categoryRepository.delete(category);
	}

	private Category findCategoryOrThrow(Long id) {
		return categoryRepository.findById(id)
				.orElseThrow(() -> new ResourceNotFoundException("Category " + id + " not found"));
	}

}
